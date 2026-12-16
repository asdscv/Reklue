import { resolveLocale } from './locale-utils'
import type { PublicListingPreview } from '../types/database'

/**
 * Shared flashcard copy for guest study and public deck previews.
 */
export const TRIAL_SIZE = 10

export type TrialLang = 'en' | 'ko' | 'ja' | 'zh' | 'vi' | 'th' | 'id' | 'es'

export interface TrialCopy {
  start: string
  startHint: string
  reveal: string
  known: string
  unknown: string
  progress: (done: number, total: number) => string
  doneTitle: (known: number, total: number) => string
  doneBody: string
  saveCta: string
  memberCta: string
  again: string
  brain: string
  close: string
}

const COPY: Record<TrialLang, TrialCopy> = {
  ko: {
    start: '가입 없이 10개 외워보기', startHint: '플래시카드로 바로 — 2분이면 끝나요', reveal: '뜻 보기', known: '알았어요', unknown: '몰랐어요',
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `${t}개 중 ${k}개를 알았어요`,
    doneBody: '모르는 단어는 간격 반복으로 잊기 직전에 다시 보여 드려요. 가입하면 이 단어장을 그대로 이어서 외울 수 있어요.',
    saveCta: '무료 가입하고 이어서 외우기', memberCta: '내 덱에 추가하고 이어서', again: '다른 10개', brain: '두뇌 게임 하러 가기', close: '닫기',
  },
  en: {
    start: 'Try 10 words — no sign-up', startHint: 'Flashcards right here, about 2 minutes', reveal: 'Show meaning', known: 'Knew it', unknown: "Didn't know",
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `You knew ${k} of ${t}`,
    doneBody: 'Words you missed come back just before you would forget them (spaced repetition). Sign up to keep going with this deck.',
    saveCta: 'Sign up free and keep going', memberCta: 'Add to my decks and continue', again: 'Another 10', brain: 'Play a brain game', close: 'Close',
  },
  ja: {
    start: '登録なしで10語試す', startHint: 'その場でフラッシュカード、約2分', reveal: '意味を見る', known: '知ってた', unknown: '知らなかった',
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `${t}語中${k}語を知っていました`,
    doneBody: '覚えていない単語は、忘れる直前にもう一度出題します（間隔反復）。登録するとこの単語帳を続けて学習できます。',
    saveCta: '無料登録して続ける', memberCta: '自分のデッキに追加して続ける', again: '別の10語', brain: '脳トレゲームへ', close: '閉じる',
  },
  zh: {
    start: '免注册试背10个单词', startHint: '直接用闪卡，大约2分钟', reveal: '查看释义', known: '认识', unknown: '不认识',
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `${t}个中认识${k}个`,
    doneBody: '不认识的单词会在快要忘记前再次出现（间隔重复）。注册后可继续学习这个词库。',
    saveCta: '免费注册继续学习', memberCta: '添加到我的卡组并继续', again: '再来10个', brain: '去玩脑力游戏', close: '关闭',
  },
  vi: {
    start: 'Học thử 10 từ — không cần đăng ký', startHint: 'Thẻ ghi nhớ ngay tại đây, khoảng 2 phút', reveal: 'Xem nghĩa', known: 'Đã biết', unknown: 'Chưa biết',
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `Bạn đã biết ${k}/${t} từ`,
    doneBody: 'Từ chưa nhớ sẽ quay lại ngay trước khi bạn quên (lặp lại ngắt quãng). Đăng ký để học tiếp bộ từ này.',
    saveCta: 'Đăng ký miễn phí và học tiếp', memberCta: 'Thêm vào bộ thẻ của tôi', again: '10 từ khác', brain: 'Chơi trò chơi trí não', close: 'Đóng',
  },
  th: {
    start: 'ลองจำ 10 คำ ไม่ต้องสมัคร', startHint: 'แฟลชการ์ดตรงนี้เลย ประมาณ 2 นาที', reveal: 'ดูความหมาย', known: 'รู้แล้ว', unknown: 'ยังไม่รู้',
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `รู้ ${k} จาก ${t} คำ`,
    doneBody: 'คำที่ยังจำไม่ได้จะกลับมาก่อนที่คุณจะลืม (ทบทวนแบบเว้นระยะ) สมัครเพื่อเรียนชุดคำนี้ต่อ',
    saveCta: 'สมัครฟรีแล้วเรียนต่อ', memberCta: 'เพิ่มในเด็คของฉันแล้วเรียนต่อ', again: 'อีก 10 คำ', brain: 'ไปเล่นเกมฝึกสมอง', close: 'ปิด',
  },
  id: {
    start: 'Coba 10 kata — tanpa daftar', startHint: 'Flashcard langsung di sini, sekitar 2 menit', reveal: 'Lihat arti', known: 'Tahu', unknown: 'Belum tahu',
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `Kamu tahu ${k} dari ${t}`,
    doneBody: 'Kata yang belum hafal muncul lagi tepat sebelum kamu lupa (pengulangan berjarak). Daftar untuk melanjutkan dek ini.',
    saveCta: 'Daftar gratis dan lanjutkan', memberCta: 'Tambahkan ke dek saya', again: '10 kata lain', brain: 'Main game otak', close: 'Tutup',
  },
  es: {
    start: 'Prueba 10 palabras sin registrarte', startHint: 'Tarjetas aquí mismo, unos 2 minutos', reveal: 'Ver significado', known: 'La sabía', unknown: 'No la sabía',
    progress: (d, t) => `${d} / ${t}`, doneTitle: (k, t) => `Sabías ${k} de ${t}`,
    doneBody: 'Las palabras que fallaste vuelven justo antes de que las olvides (repetición espaciada). Regístrate para seguir con este mazo.',
    saveCta: 'Regístrate gratis y sigue', memberCta: 'Añadir a mis mazos y seguir', again: 'Otras 10', brain: 'Jugar un juego mental', close: 'Cerrar',
  },
}

export function trialCopy(lang: string | null | undefined): TrialCopy {
  return COPY[resolveLocale(lang)]
}

/** Ten cards drawn without repeats; a missed card goes back once to the end of the round. */
export function drawTrial<T>(rows: readonly T[], random: () => number = Math.random, size = TRIAL_SIZE): T[] {
  const pool = rows.slice()
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, size)
}

export interface TrialRow {
  term: string
  meaning: string
  example?: string
  exampleNote?: string
}

export function starterTrialRows(preview: PublicListingPreview): TrialRow[] {
  return preview.sample_fields.flatMap(({ field_values }) => {
    const { front, back, reading, example_front, example_back, alt, situation } = field_values
    if (typeof front !== 'string' || typeof back !== 'string' || !front.trim() || !back.trim()) return []
    return [{
      term: typeof reading === 'string' && reading && reading !== front ? front + '（' + reading + '）' : front,
      meaning: back,
      example: typeof example_front === 'string' ? example_front : typeof alt === 'string' ? alt : undefined,
      exampleNote: typeof example_back === 'string' ? example_back : typeof situation === 'string' ? situation : undefined,
    }]
  })
}
