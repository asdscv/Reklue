#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml==6.0.3"]
# ///
"""이 컴퓨터에서 .github/workflows/ci.yml 의 검사를 돌린다.

검사 목록은 ci.yml 하나뿐이다. 여기에 복사하지 않고 그 파일의 run 단계를 순서대로 실행한다.
커밋된 내용만, 깨끗한 체크아웃에서 검사한다. Supabase·Postgres 가 필요한 작업은 GitHub CI 에 남긴다.

  scripts/local_ci.py            지금 HEAD 검사
  scripts/local_ci.py <커밋>     그 커밋 검사
  scripts/local_ci.py --only arch  이름에 그 말이 든 단계만(전체 통과로 치지 않는다)
  scripts/local_ci.py --list     실행할 단계만 출력

종료 코드: 0 통과 · 1 검사 실패 · 2 실행하지 못함
"""
import argparse, fcntl, json, os, re, shutil, signal, subprocess, sys, time
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CACHE = Path(os.environ.get("REKLUE_REPAIR_HOME") or Path.home() / ".local/share/reklue-repair") / "ci"
REQUIRED = {"lint-typecheck", "unit-tests", "arch-guard"}  # 이 작업이 로컬에서 빠지면 «통과»를 내지 않는다
STEP_TIMEOUT = 1800


class CannotRun(Exception):
    pass


def git(*args):
    return subprocess.run(["git", "-c", "core.hooksPath=/dev/null", *args], cwd=ROOT, check=True,
                          capture_output=True, text=True).stdout.strip()


def plan(workflow):
    """(로컬 작업, GitHub 에 남기는 작업). 모르는 설정은 조용히 건너뛰지 않고 멈춘다."""
    local, remote = {}, []
    for name, job in workflow["jobs"].items():
        uses = [s["uses"].split("@")[0] for s in job["steps"] if "uses" in s]
        if "services" in job or "supabase/setup-cli" in uses:
            remote.append(name)
        elif "github.base_ref == 'main'" in str(job.get("if", "")):
            remote.append(name)  # main 승격 PR 에만 해당
        elif odd := {"if", "needs", "strategy", "container", "env"} & set(job):
            raise CannotRun(f"{name}: 로컬에서 지원하지 않는 설정 {sorted(odd)}")
        else:
            local[name] = [step(name, s, workflow.get("env") or {}) for s in job["steps"]]
    if missing := REQUIRED - set(local):
        raise CannotRun(f"로컬에서 돌아야 하는 작업이 없습니다: {sorted(missing)}")
    return local, remote


def step(job, s, env):
    fill = lambda v: re.sub(r"\$\{\{\s*env\.(\w+)\s*\}\}", lambda m: str(env[m[1]]), str(v))
    if "uses" in s:
        action, given = s["uses"].split("@")[0], s.get("with") or {}
        if action in ("actions/checkout", "actions/upload-artifact"):
            return ("skip", action, None, ".")
        if action == "pnpm/action-setup":
            return ("pnpm", action, fill(given["version"]), ".")
        if action == "actions/setup-node":
            return ("node", action, fill(given["node-version"]), ".")
        raise CannotRun(f"{job}: 로컬에서 지원하지 않는 단계 {s['uses']}")
    if "if" in s or "env" in s or "${{" in s["run"]:
        raise CannotRun(f"{job}: 로컬에서 풀 수 없는 조건이나 식: {s.get('name')}")
    return ("run", s.get("name") or s["run"].strip().splitlines()[0], s["run"], s.get("working-directory", "."))


def node_bin(version):
    found = sorted((Path.home() / ".nvm/versions/node").glob(f"v{version}.*/bin"),
                   key=lambda p: [int(n) for n in p.parent.name[1:].split(".")])
    if not found:
        raise CannotRun(f"Node {version} 이 없습니다: nvm install {version}")
    return found[-1]


def pnpm_bin(version, env):
    home = CACHE / f"pnpm-{version}"
    if not (home / "node_modules/.bin/pnpm").exists():
        subprocess.run(["npm", "install", "--silent", "--no-audit", "--no-fund", "--prefix", str(home), f"pnpm@{version}"],
                       check=True, env=env, stdout=subprocess.DEVNULL, timeout=600)
    return home / "node_modules/.bin"


def linux_fence(hidden, allowed):
    """WSL·리눅스는 bubblewrap. 없으면 돌리지 않는다. 다른 프로세스의 환경변수와 윈도우 드라이브·프로그램도 가린다."""
    bwrap = shutil.which("bwrap")
    if not bwrap:
        raise CannotRun("bubblewrap 이 없습니다: sudo apt install bubblewrap")
    out = [bwrap, "--die-with-parent", "--dev-bind", "/", "/", "--unshare-pid", "--proc", "/proc", "--unsetenv", "WSL_INTEROP"]
    windows = [d for d in Path("/mnt").glob("?") if d.is_dir()]
    for p in [*hidden, *windows, Path("/run/WSL"), Path("/run/docker.sock"), Path(f"/run/user/{os.getuid()}")]:
        if p.exists():
            real = str(p.resolve())
            out += ["--tmpfs", real] if p.is_dir() else ["--ro-bind", "/dev/null", real]
    for p, mode in allowed:
        if p.exists():
            out += [mode, str(p.resolve()), str(p.resolve())]
    return [*out, "--"]


def fence():
    """검사하는 코드(자율 수리가 고친 코드 포함)가 이 컴퓨터의 자격 증명을 읽지 못하게 한다."""
    home = Path.home().resolve()
    hidden = [home / d for d in (".ssh", ".config", ".aws", ".netrc", ".npmrc", ".zshrc", ".zprofile", ".zsh_history", ".bash_history",
                                 ".codex", ".supabase", ".wrangler", ".local/share",
                                 "Library/Keychains", "Library/Preferences/.wrangler/config")] + sorted(home.glob(".claude*"))
    # 검사용 체크아웃은 .local/share 안에 있다
    allowed = [CACHE.resolve(), home / ".local/share/uv", home / ".local/share/pnpm"]
    if sys.platform != "darwin":
        return linux_fence(hidden, [(p, "--bind") for p in allowed])
    paths = lambda found: " ".join(f"(subpath {json.dumps(str(p))})" for p in found)
    rules = ["(version 1)", "(allow default)",
             f"(deny file-read-data file-write* {paths(hidden)})",
             f"(allow file-read-data file-read* file-write* {paths(allowed)})",
             '(deny process-exec (literal "/usr/bin/security") (literal "/bin/launchctl") (literal "/usr/bin/open"))',
             '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc"))']
    return ["/usr/bin/sandbox-exec", "-p", "\n".join(rules)]


def run_step(command, cwd, env):
    # GitHub 의 기본 셸과 같은 bash -e. 다른 작업에 밀리도록 우선순위를 낮춘다.
    proc = subprocess.Popen(["nice", "-n", "10", *fence(), "bash", "-e", "-c", command], cwd=cwd, env=env,
                            stdin=subprocess.DEVNULL, start_new_session=True)
    try:
        return proc.wait(timeout=STEP_TIMEOUT)
    except subprocess.TimeoutExpired:
        print("제한 시간을 넘겨 멈췄습니다.", flush=True)
        return 124
    finally:  # 시간 초과·중단 신호에서 자식까지 정리
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ref", nargs="?", default="HEAD")
    ap.add_argument("--only", action="append")
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()
    sha = git("rev-parse", "--verify", f"{args.ref}^{{commit}}")
    local, remote = plan(yaml.safe_load(git("show", f"{sha}:.github/workflows/ci.yml")))
    print(f"로컬 검사 {sha[:8]} · {', '.join(local)}\nGitHub CI 에 남김: {', '.join(remote)}", flush=True)
    if args.list:
        for name, steps in local.items():
            for kind, title, *_ in steps:
                if kind == "run":
                    print(f"  {name}: {title}")
        return 0

    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    CACHE.mkdir(parents=True, exist_ok=True)
    lock = (CACHE / "lock").open("w")
    fcntl.flock(lock, fcntl.LOCK_EX)
    tree, tmp = CACHE / "tree", CACHE / "tmp"

    def clean():
        subprocess.run(["git", "worktree", "remove", "--force", str(tree)], cwd=ROOT, capture_output=True)
        shutil.rmtree(tree, ignore_errors=True)
        shutil.rmtree(tmp, ignore_errors=True)

    clean()  # 전원이 꺼져 남은 체크아웃
    tmp.mkdir()
    try:
        git("worktree", "add", "--detach", "-q", str(tree), sha)
        base = {k: v for k, v in os.environ.items()
                if not re.search(r"TOKEN|SECRET|PASSWORD|_KEY|^CLAUDE|^ANTHROPIC|^SSH_AUTH", k)}
        # 코어마다 하나씩 띄우면 다른 작업과 겹쳐 시험 제한 시간을 넘긴다. GitHub 러너와 같은 수준으로 묶는다.
        workers = dict.fromkeys(("VITEST_MAX_WORKERS", "VITEST_MAX_FORKS", "VITEST_MAX_THREADS"), "4")
        base |= {"CI": "true", "TMPDIR": str(tmp)} | workers
        installed = set()
        for name, steps in local.items():
            env, paths = dict(base), {}
            for kind, title, value, where in steps:
                if kind in ("node", "pnpm"):  # 고정한 pnpm 이 Node 쪽 전역 pnpm 보다 앞선다
                    paths[kind] = str(node_bin(value) if kind == "node" else pnpm_bin(value, env))
                    env["PATH"] = ":".join([*(paths[k] for k in ("pnpm", "node") if k in paths), base["PATH"]])
                elif kind == "run":
                    if value.startswith("pnpm install") and value in installed:
                        continue  # 작업들이 한 체크아웃을 같이 쓴다
                    if args.only and not value.startswith("pnpm install") and not any(o.lower() in title.lower() for o in args.only):
                        continue
                    print(f"\n=== {name} · {title}", flush=True)
                    began = time.time()
                    code = run_step(value, tree / where, env)
                    print(f"--- {code} ({time.time() - began:.0f}초)", flush=True)
                    if code:
                        print(f"실패: {name} · {title}")
                        if os.getloadavg()[0] > 2 * (os.cpu_count() or 1):
                            raise CannotRun("컴퓨터가 너무 바빠 진짜 실패인지 알 수 없습니다. 한가할 때 다시 돌리세요")
                        return 1
                    installed.add(value)
    finally:
        clean()
    print("\n고른 단계만 통과(전체 통과 아님)" if args.only else "\n로컬 검사 통과")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (CannotRun, subprocess.SubprocessError, OSError, KeyError, yaml.YAMLError) as error:
        print(f"실행하지 못함: {error} {(getattr(error, 'stderr', '') or '')}", file=sys.stderr)
        sys.exit(2)
