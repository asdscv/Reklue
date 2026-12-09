// Crawler copy for the brain-training pages (/brain, /brain/play/:gameId).
//
// Game names, one-line descriptions, rule cards ("mechanics"), the difficulty explanation and
// the medical disclaimer come from the app's own `brain` locale files, so a crawler reads the
// same words a player sees. Only the page chrome below (titles, headings, FAQ wording) lives here,
// for the indexable locales; other UI locales get the English page with noindex.
//
// Guardrails (same as validateBrainArticle): no medical, IQ or promised-improvement wording.
// Games are described as games; the level is performance at that game only.
import { BRAIN_GAMES } from '../../packages/shared/lib/brain-games/catalog.ts'
import { INDEXABLE_LOCALES } from './constants.js'
import brain_en from '../../packages/web/public/locales/en/brain.json'
import brain_ko from '../../packages/web/public/locales/ko/brain.json'
import brain_ja from '../../packages/web/public/locales/ja/brain.json'
import brain_vi from '../../packages/web/public/locales/vi/brain.json'

const BRAIN_LOCALE = { en: brain_en, ko: brain_ko, ja: brain_ja, vi: brain_vi }

export const BRAIN_HUB_PATH = '/brain'
export const BRAIN_GAME_IDS = BRAIN_GAMES.map((g) => g.id)

export function brainGamePath(id) {
  return `/brain/play/${id}`
}

/** Every crawlable brain path, hub first — sitemap, robots tests and llms.txt read this. */
export function brainSeoPaths() {
  return [BRAIN_HUB_PATH, ...BRAIN_GAME_IDS.map(brainGamePath)]
}

export function isBrainGameId(id) {
  return BRAIN_GAME_IDS.includes(id)
}

const COPY = {
  en: {
    gameTitle: (name) => `${name} — Free Online Brain Game, No Sign-up`,
    gameDesc: (name, desc) => `${desc} Play ${name} free in your browser — no account needed. Difficulty adapts as you play.`,
    hubTitle: (n) => `Free Brain Training Games — ${n} Puzzles, No Sign-up`,
    hubDesc: (n) => `Play ${n} free brain games in your browser: number hunts, memory grids, code breaking, mazes and more. No account needed; difficulty adapts as you play.`,
    playFree: 'Play now — no sign-up',
    unlocks: 'Rules that unlock as you level up',
    related: 'More brain games',
    articles: 'Game guides',
    learnHeading: 'After the game: learn a few words',
    learnBody: 'Warmed up? Keep going with a five-minute review of a free word list. Reklue schedules each word with spaced repetition, so the next review comes back at the right time. Every official word list also opens a free 10-word trial — no account needed.',
    learnCta: 'Browse free word lists',
    faqHeading: 'Frequently asked questions',
    qFree: (name) => `Is ${name} free, and do I need an account?`,
    aFree: (name) => `${name} is free to play in your browser without signing up. Create a free account only if you want your levels and records kept across devices.`,
    qLevel: 'How does the difficulty work?',
    qKind: (name) => `What kind of game is ${name}?`,
    aKind: (desc, skill) => `${desc} It is one of the ${skill} games in Reklue Brain Training.`,
    qMedical: 'Is this a medical or cognitive test?',
    qLearn: 'Can I study vocabulary in the same app?',
    aLearn: 'Yes. After a round you can open a free official word list and review it with spaced-repetition flashcards.',
    hubQFree: 'Are the brain games free?',
    hubAFree: (n) => `Yes. All ${n} games are free to play in the browser without an account. A free account keeps your levels, records and weekly training across devices.`,
    hubQWhich: 'Which games are there?',
    hubQSession: 'How long should a session be?',
    list: (names) => names.join(', '),
  },
  ko: {
    gameTitle: (name) => `${name} 게임 — 가입 없이 무료 온라인 두뇌 게임`,
    gameDesc: (name, desc) => `${desc} ${name} 게임을 가입 없이 브라우저에서 바로 무료로 플레이하세요. 실력에 맞춰 난이도가 바뀌어요.`,
    hubTitle: (n) => `무료 두뇌 게임 ${n}종 — 가입 없이 바로 플레이`,
    hubDesc: (n) => `숫자 순서, 순간 기억, 숫자 야구, 미로 찾기 등 두뇌 게임 ${n}종을 가입 없이 브라우저에서 무료로 즐기세요. 플레이에 맞춰 난이도가 바뀌어요.`,
    playFree: '바로 플레이 (가입 없이)',
    unlocks: '레벨이 오르면 나오는 규칙',
    related: '다른 두뇌 게임',
    articles: '게임 가이드 글',
    learnHeading: '게임 다음엔 단어 학습',
    learnBody: '머리가 풀렸다면 이어서 무료 단어장을 5분만 복습해 보세요. Reklue는 간격 반복으로 단어마다 다음 복습 시점을 잡아 줘요. 공식 단어장마다 가입 없이 10단어를 바로 체험할 수 있어요.',
    learnCta: '무료 단어장 보기',
    faqHeading: '자주 묻는 질문',
    qFree: (name) => `${name} 게임은 무료인가요? 가입해야 하나요?`,
    aFree: (name) => `${name} 게임은 가입 없이 브라우저에서 무료로 할 수 있어요. 레벨과 기록을 기기 간에 보관하고 싶을 때만 무료 계정을 만들면 돼요.`,
    qLevel: '난이도는 어떻게 정해지나요?',
    qKind: (name) => `${name} 게임은 어떤 게임인가요?`,
    aKind: (desc, skill) => `${desc} Reklue 두뇌 트레이닝의 «${skill}» 게임이에요.`,
    qMedical: '의료용 검사나 지능 검사인가요?',
    qLearn: '같은 앱에서 단어 공부도 할 수 있나요?',
    aLearn: '네. 게임을 한 판 한 뒤 무료 공식 단어장을 열어 간격 반복 플래시카드로 복습할 수 있어요.',
    hubQFree: '두뇌 게임은 무료인가요?',
    hubAFree: (n) => `${n}가지 게임 모두 가입 없이 브라우저에서 무료로 할 수 있어요. 무료 계정을 만들면 레벨·기록·주간 훈련이 기기 간에 보관돼요.`,
    hubQWhich: '어떤 게임이 있나요?',
    hubQSession: '한 번에 얼마나 하면 되나요?',
    list: (names) => names.join(', '),
  },
  ja: {
    gameTitle: (name) => `${name} — 登録不要の無料脳トレゲーム`,
    gameDesc: (name, desc) => `${desc} ${name}は登録なしでブラウザから無料で遊べます。プレイに合わせて難しさが変わります。`,
    hubTitle: (n) => `無料の脳トレゲーム${n}種 — 登録なしですぐ遊べる`,
    hubDesc: (n) => `数字さがし、瞬間記憶、数字当て、迷路など${n}種類の脳トレゲームを、登録なしでブラウザから無料で。プレイに合わせて難しさが変わります。`,
    playFree: '登録なしですぐ遊ぶ',
    unlocks: 'レベルが上がると登場するルール',
    related: 'ほかの脳トレゲーム',
    articles: 'ゲームの解説記事',
    learnHeading: 'ゲームの後は単語学習',
    learnBody: '頭がほぐれたら、続けて無料の単語帳を5分だけ復習してみましょう。Reklueは間隔反復で単語ごとに次の復習タイミングを決めます。公式単語帳はどれも、登録なしで10語をすぐ試せます。',
    learnCta: '無料の単語帳を見る',
    faqHeading: 'よくある質問',
    qFree: (name) => `${name}は無料ですか？登録は必要ですか？`,
    aFree: (name) => `${name}は登録なしでブラウザから無料で遊べます。レベルや記録を端末間で残したいときだけ、無料アカウントを作成してください。`,
    qLevel: '難しさはどう決まりますか？',
    qKind: (name) => `${name}はどんなゲームですか？`,
    aKind: (desc, skill) => `${desc} Reklue脳トレの「${skill}」のゲームです。`,
    qMedical: '医療用の検査や知能検査ですか？',
    qLearn: '同じアプリで単語の勉強もできますか？',
    aLearn: 'はい。ゲームの後に無料の公式単語帳を開き、間隔反復のフラッシュカードで復習できます。',
    hubQFree: '脳トレゲームは無料ですか？',
    hubAFree: (n) => `${n}種類すべて、登録なしでブラウザから無料で遊べます。無料アカウントを作ると、レベル・記録・週間トレーニングが端末間で保存されます。`,
    hubQWhich: 'どんなゲームがありますか？',
    hubQSession: '1回にどれくらい遊べばいいですか？',
    list: (names) => names.join('、'),
  },
  vi: {
    gameTitle: (name) => `${name} — Trò chơi trí não miễn phí, không cần đăng ký`,
    gameDesc: (name, desc) => `${desc} Chơi ${name} miễn phí ngay trên trình duyệt, không cần tài khoản. Độ khó thay đổi theo cách bạn chơi.`,
    hubTitle: (n) => `${n} trò chơi luyện trí não miễn phí — chơi ngay, không cần đăng ký`,
    hubDesc: (n) => `Chơi ${n} trò chơi trí não miễn phí trên trình duyệt: tìm số, ô sáng, đoán mã số, mê cung và nhiều hơn nữa. Không cần tài khoản; độ khó thay đổi theo cách bạn chơi.`,
    playFree: 'Chơi ngay — không cần đăng ký',
    unlocks: 'Luật mới mở khi lên cấp',
    related: 'Trò chơi trí não khác',
    articles: 'Bài hướng dẫn trò chơi',
    learnHeading: 'Sau trò chơi, học vài từ vựng',
    learnBody: 'Đã khởi động xong? Hãy ôn một bộ từ vựng miễn phí trong năm phút. Reklue dùng lặp lại ngắt quãng để hẹn lần ôn tiếp theo cho từng từ. Mỗi bộ từ vựng chính thức đều cho học thử 10 từ mà không cần tài khoản.',
    learnCta: 'Xem bộ từ vựng miễn phí',
    faqHeading: 'Câu hỏi thường gặp',
    qFree: (name) => `${name} có miễn phí không? Có cần tài khoản không?`,
    aFree: (name) => `Bạn có thể chơi ${name} miễn phí trên trình duyệt mà không cần đăng ký. Chỉ cần tạo tài khoản miễn phí nếu muốn lưu cấp độ và kỷ lục trên nhiều thiết bị.`,
    qLevel: 'Độ khó được quyết định thế nào?',
    qKind: (name) => `${name} là trò chơi gì?`,
    aKind: (desc, skill) => `${desc} Đây là một trò chơi nhóm «${skill}» trong Luyện trí não của Reklue.`,
    qMedical: 'Đây có phải bài kiểm tra y tế hay trí tuệ không?',
    qLearn: 'Có thể học từ vựng trong cùng ứng dụng không?',
    aLearn: 'Có. Sau một ván, bạn có thể mở bộ từ vựng chính thức miễn phí và ôn bằng thẻ ghi nhớ lặp lại ngắt quãng.',
    hubQFree: 'Các trò chơi trí não có miễn phí không?',
    hubAFree: (n) => `Cả ${n} trò chơi đều chơi miễn phí trên trình duyệt mà không cần tài khoản. Tài khoản miễn phí giúp lưu cấp độ, kỷ lục và buổi luyện tập hằng tuần trên nhiều thiết bị.`,
    hubQWhich: 'Có những trò chơi nào?',
    hubQSession: 'Mỗi lần nên chơi bao lâu?',
    list: (names) => names.join(', '),
  },
}

/** The language a brain page is written in: its own for indexable locales with copy, else English. */
export function brainContentLang(lang) {
  return COPY[lang] && BRAIN_LOCALE[lang] && INDEXABLE_LOCALES.includes(lang) ? lang : 'en'
}

export function brainPageCopy(lang) {
  return COPY[brainContentLang(lang)]
}

function strings(lang) {
  return BRAIN_LOCALE[brainContentLang(lang)]
}

/** Everything a game page says about one game, in one language. */
export function brainGameInfo(id, lang) {
  const entry = BRAIN_GAMES.find((g) => g.id === id)
  if (!entry) return null
  const s = strings(lang)
  const game = s.games[id]
  if (!game) return null
  const mechanics = Object.values(s.mechanics?.[id] || {}).filter((m) => m?.title && m?.body)
  return {
    id,
    name: game.name,
    desc: game.desc,
    skill: entry.skill,
    skillLabel: s.skills[entry.skill],
    mechanics,
  }
}

/** Shared app strings a brain page quotes verbatim. */
export function brainStrings(lang) {
  const s = strings(lang)
  return {
    title: s.title,
    subtitle: s.subtitle,
    disclaimer: s.disclaimer,
    howTo: s.intro.howTo,
    firstPlacement: s.intro.firstPlacement,
    practiceNote: s.intro.practiceNote,
    howItWorks: s.home.howItWorks,
    dose: s.training.dose,
    skills: s.skills,
  }
}

/** Same skill first, then the rest — internal links between game pages. */
export function relatedBrainGames(id, limit = 6) {
  const self = BRAIN_GAMES.find((g) => g.id === id)
  if (!self) return []
  const others = BRAIN_GAMES.filter((g) => g.id !== id)
  return [...others.filter((g) => g.skill === self.skill), ...others.filter((g) => g.skill !== self.skill)]
    .slice(0, limit)
    .map((g) => g.id)
}

export function brainGamesBySkill() {
  const groups = {}
  for (const g of BRAIN_GAMES) (groups[g.skill] ||= []).push(g.id)
  return groups
}
