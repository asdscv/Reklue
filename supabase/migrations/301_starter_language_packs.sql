BEGIN;

-- Supabase installs uuid-ossp in extensions; the plain PostgreSQL CI installs it in public.
SET LOCAL search_path = public, extensions;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS starter_explanation_language text
    CHECK (starter_explanation_language IN ('en', 'ko', 'ja', 'zh', 'es', 'vi', 'th', 'id')),
  ADD COLUMN IF NOT EXISTS starter_learning_language text
    CHECK (starter_learning_language IN ('en', 'ko', 'ja', 'zh', 'es', 'vi', 'th', 'id'));

INSERT INTO public.card_templates (
  id, user_id, name, fields, front_layout, back_layout, is_default
) VALUES (
  '79706950-a834-4436-9e9c-8fae3c34a687',
  '00000000-0000-0000-0000-000000000001',
  'Official Hangul',
  '[
    {"key":"front","name":"Hangul","type":"text","order":0},
    {"key":"back","name":"Sound or meaning","type":"text","order":1},
    {"key":"example_back","name":"How to read it","type":"text","order":2}
  ]'::jsonb,
  '[{"field_key":"front","style":"primary"}]'::jsonb,
  '[
    {"field_key":"back","style":"primary"},
    {"field_key":"example_back","style":"detail"}
  ]'::jsonb,
  false
)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_namespace constant uuid := '578f9c03-8c66-4d1e-b0f1-7d32f5a7d893';
  v_source_file constant text := 'supabase/migrations/301_starter_language_packs.sql';
  v_pack record;
  v_cards jsonb;
  v_result jsonb;
BEGIN
  -- The first ten cards form a small reading lesson. The rest build the basic
  -- alphabet and put it to use in short words and common expressions.
  SELECT jsonb_agg(jsonb_build_object(
    'id', uuid_generate_v5(v_namespace, 'hangul-en:' || letter),
    'sort_position', position - 1,
    'field_values', jsonb_build_object('front', letter, 'back', answer, 'example_back', note)
  ) ORDER BY position) INTO v_cards
  FROM (VALUES
    (1,  'ㅏ', 'a', 'Open ah, as in father.'),
    (2,  'ㅣ', 'i', 'Like ee in see.'),
    (3,  'ㅇ', 'Silent at the start. ng at the end.', '아 starts with the vowel. 방 ends in ng.'),
    (4,  '아', 'a', 'ㅇ + ㅏ. The initial ㅇ is silent.'),
    (5,  '이', 'i', 'ㅇ + ㅣ. The initial ㅇ is silent.'),
    (6,  'ㄴ', 'n', 'Like n in no.'),
    (7,  '나', 'na · I or me (casual)', 'ㄴ + ㅏ. Read the consonant before the vowel.'),
    (8,  'ㅁ', 'm', 'Like m in map.'),
    (9,  '미', 'mi', 'ㅁ + ㅣ. Read it as one syllable.'),
    (10, '아이', 'ai · child', '아 + 이. Read the two blocks left to right.'),
    (11, 'ㅓ', 'eo', 'One open vowel with relaxed, unrounded lips. The letters eo stand for one sound.'),
    (12, 'ㅗ', 'o', 'A rounded o. It sits under the initial consonant, as in 오.'),
    (13, 'ㅜ', 'u', 'Like oo in food. It sits under the initial consonant, as in 우.'),
    (14, 'ㅡ', 'eu', 'Keep the tongue back with unrounded lips. The letters eu stand for one sound.'),
    (15, 'ㅑ', 'ya', 'Add a y sound before ㅏ.'),
    (16, 'ㅕ', 'yeo', 'Add a y sound before ㅓ.'),
    (17, 'ㅛ', 'yo', 'Add a y sound before ㅗ.'),
    (18, 'ㅠ', 'yu', 'Add a y sound before ㅜ.'),
    (19, 'ㄱ', 'g or k', 'The sound depends on position. At the end it is an unreleased k.'),
    (20, 'ㄷ', 'd or t', 'The sound depends on position. At the end it is an unreleased t.'),
    (21, 'ㄹ', 'A light r or l', 'Usually a quick tongue tap between vowels and an l at the end.'),
    (22, 'ㅂ', 'b or p', 'The sound depends on position. At the end it is an unreleased p.'),
    (23, 'ㅅ', 's', 'Before ㅣ it sounds closer to sh, as in 시.'),
    (24, 'ㅈ', 'j-like', 'A light j or ch-like sound, depending on position.'),
    (25, 'ㅊ', 'ch', 'A ch sound with a strong puff of air.'),
    (26, 'ㅋ', 'k', 'A k sound with a strong puff of air.'),
    (27, 'ㅌ', 't', 'A t sound with a strong puff of air.'),
    (28, 'ㅍ', 'p', 'A p sound with a strong puff of air.'),
    (29, 'ㅎ', 'h', 'An h sound at the start of a syllable.'),
    (30, '가', 'ga', 'ㄱ + ㅏ. Read left to right inside this block.'),
    (31, '너', 'neo · you (casual)', 'ㄴ + ㅓ. Use with someone you know very well.'),
    (32, '모', 'mo', 'ㅁ + ㅗ. Read the top first, then the vowel below it.'),
    (33, '물', 'mul · water', 'ㅁ + ㅜ + ㄹ. The final consonant goes underneath the vowel.'),
    (34, '오이', 'oi · cucumber', '오 + 이. Two blocks, two syllables.'),
    (35, '문', 'mun · door', 'ㅁ + ㅜ + ㄴ. The bottom ㄴ ends the syllable.'),
    (36, '집', 'jip · home or house', 'ㅈ + ㅣ + ㅂ. Close your lips on the final ㅂ.'),
    (37, '밥', 'bap · cooked rice or a meal', 'ㅂ + ㅏ + ㅂ. At the end, close your lips without releasing the p.'),
    (38, '사람', 'saram · person', '사 + 람. The ㄹ starts the second block.'),
    (39, '이름', 'ireum · name', '이 + 름. The ㅡ in 름 is a single sound.'),
    (40, '친구', 'chingu · friend', '친 + 구. The ㅊ in 친 has a puff of air.'),
    (41, '한국', 'Hanguk · Korea', '한 + 국. Close the second syllable on ㄱ.'),
    (42, '네', 'ne · yes (polite)', 'A short, polite answer.'),
    (43, '아니요', 'aniyo · no (polite)', '아 + 니 + 요.'),
    (44, '안녕하세요', 'annyeonghaseyo · hello (polite)', '안 + 녕 + 하 + 세 + 요. A standard greeting.'),
    (45, '감사합니다', 'gamsahamnida · thank you (polite)', '감 + 사 + 합 + 니 + 다. The ㅂ before ㄴ sounds like m here.')
  ) AS lessons(position, letter, answer, note);

  v_result := public.import_official_deck(
    'starter/hangul/en', md5(v_cards::text),
    jsonb_build_object(
      'name', 'Hangul from Zero', 'description', 'Read your first Korean letters, build syllables, and learn simple words with English explanations.',
      'source_file', v_source_file, 'source_language', 'ko', 'target_language', 'en',
      'learning_language', 'ko', 'native_languages', ARRAY['en', 'ko'],
      'category', 'language', 'icon', '🔤', 'template_id', '79706950-a834-4436-9e9c-8fae3c34a687',
      'tags', ARRAY['starter_pack', 'official', 'category:hangul', 'level:hangul-start', 'source:ko', 'target:en']
    ),
    v_cards
  );
  UPDATE public.decks SET study_level = 'beginner' WHERE id = (v_result->>'deck_id')::uuid;
  UPDATE public.marketplace_listings SET study_level = 'beginner' WHERE deck_id = (v_result->>'deck_id')::uuid;

  FOR v_pack IN
    SELECT * FROM (VALUES
      ('ko', '생활영어 첫걸음', '인사와 부탁, 길 찾기에 바로 쓰는 기초 영어 표현입니다.'),
      ('ja', 'はじめての日常英語', 'あいさつ、お願い、道案内で使える基本表現を練習します。'),
      ('zh', '日常英语入门', '练习打招呼、请求帮助和问路时常用的基础表达。'),
      ('es', 'Primeros pasos en inglés cotidiano', 'Practica saludos, peticiones y frases para orientarte.'),
      ('vi', 'Tiếng Anh giao tiếp nhập môn', 'Luyện các câu chào hỏi, nhờ giúp đỡ và hỏi đường.'),
      ('th', 'เริ่มต้นภาษาอังกฤษในชีวิตประจำวัน', 'ฝึกคำทักทาย คำขอความช่วยเหลือ และประโยคถามทาง'),
      ('id', 'Langkah pertama bahasa Inggris sehari-hari', 'Latih sapaan, permintaan bantuan, dan cara bertanya arah.')
    ) AS packs(lang, title, description)
  LOOP
    SELECT jsonb_agg(jsonb_build_object(
      'id', uuid_generate_v5(v_namespace, 'daily-english:' || v_pack.lang || ':' || phrase),
      'sort_position', position - 1,
      'field_values', jsonb_build_object('front', phrase, 'back', to_jsonb(phrases)->>v_pack.lang)
    ) ORDER BY position) INTO v_cards
    FROM (VALUES
      (1,  'Hello.', '안녕하세요.', 'こんにちは。', '你好。', 'Hola.', 'Xin chào.', 'สวัสดี', 'Halo.'),
      (2,  'Thank you.', '감사합니다.', 'ありがとうございます。', '谢谢。', 'Gracias.', 'Cảm ơn.', 'ขอบคุณ', 'Terima kasih.'),
      (3,  'Yes.', '네.', 'はい。', '是的。', 'Sí.', 'Vâng.', 'ใช่', 'Ya.'),
      (4,  'No.', '아니요.', 'いいえ。', '不是。', 'No.', 'Không.', 'ไม่ใช่', 'Tidak.'),
      (5,  'Excuse me.', '실례합니다.', 'すみません。', '不好意思，打扰一下。', 'Disculpe.', 'Xin phép làm phiền.', 'ขอโทษนะคะ / ครับ', 'Permisi.'),
      (6,  'I’m sorry.', '죄송합니다.', 'ごめんなさい。', '对不起。', 'Lo siento.', 'Tôi xin lỗi.', 'ขอโทษ', 'Maaf.'),
      (7,  'Nice to meet you.', '만나서 반가워요.', 'はじめまして。', '很高兴认识你。', 'Mucho gusto.', 'Rất vui được gặp bạn.', 'ยินดีที่ได้รู้จัก', 'Senang bertemu dengan Anda.'),
      (8,  'How are you?', '잘 지내세요?', 'お元気ですか？', '你好吗？', '¿Cómo estás?', 'Bạn khỏe không?', 'สบายดีไหม', 'Apa kabar?'),
      (9,  'Could you help me?', '도와주시겠어요?', '手伝っていただけますか？', '你能帮我一下吗？', '¿Podría ayudarme?', 'Bạn có thể giúp tôi được không?', 'ช่วยหน่อยได้ไหม', 'Bisakah Anda membantu saya?'),
      (10, 'See you later.', '나중에 봐요.', 'またあとで。', '回头见。', 'Hasta luego.', 'Hẹn gặp lại.', 'แล้วเจอกัน', 'Sampai nanti.'),
      (11, 'I don’t understand.', '이해가 안 돼요.', 'わかりません。', '我不明白。', 'No entiendo.', 'Tôi không hiểu.', 'ไม่เข้าใจ', 'Saya tidak mengerti.'),
      (12, 'Could you say that again?', '다시 말씀해 주시겠어요?', 'もう一度言っていただけますか？', '能再说一遍吗？', '¿Podría repetirlo?', 'Bạn có thể nói lại được không?', 'พูดอีกครั้งได้ไหม', 'Bisakah Anda mengulanginya?'),
      (13, 'Could you speak more slowly?', '좀 더 천천히 말씀해 주시겠어요?', 'もう少しゆっくり話していただけますか？', '能说慢一点吗？', '¿Podría hablar más despacio?', 'Bạn có thể nói chậm hơn được không?', 'พูดช้าลงหน่อยได้ไหม', 'Bisakah Anda berbicara lebih pelan?'),
      (14, 'Where is the restroom?', '화장실은 어디예요?', 'お手洗いはどこですか？', '洗手间在哪里？', '¿Dónde está el baño?', 'Nhà vệ sinh ở đâu?', 'ห้องน้ำอยู่ที่ไหน', 'Di mana toiletnya?'),
      (15, 'How much is this?', '이거 얼마예요?', 'これはいくらですか？', '这个多少钱？', '¿Cuánto cuesta esto?', 'Cái này bao nhiêu tiền?', 'อันนี้ราคาเท่าไร', 'Berapa harga ini?'),
      (16, 'I’d like some water, please.', '물 좀 주세요.', 'お水をお願いします。', '请给我一些水。', 'Quisiera un poco de agua, por favor.', 'Cho tôi xin ít nước.', 'ขอน้ำหน่อยค่ะ / ครับ', 'Tolong beri saya air minum.'),
      (17, 'Can I pay by card?', '카드로 결제할 수 있나요?', 'カードで払えますか？', '可以刷卡吗？', '¿Puedo pagar con tarjeta?', 'Tôi có thể thanh toán bằng thẻ không?', 'จ่ายด้วยบัตรได้ไหม', 'Bisakah saya bayar dengan kartu?'),
      (18, 'I’m looking for the station.', '역을 찾고 있어요.', '駅を探しています。', '我在找车站。', 'Estoy buscando la estación.', 'Tôi đang tìm nhà ga.', 'กำลังหาสถานีอยู่', 'Saya sedang mencari stasiun.'),
      (19, 'What time is it?', '지금 몇 시예요?', '今何時ですか？', '现在几点？', '¿Qué hora es?', 'Bây giờ là mấy giờ?', 'ตอนนี้กี่โมงแล้ว', 'Sekarang jam berapa?'),
      (20, 'I have a question.', '질문이 있어요.', '質問があります。', '我有个问题。', 'Tengo una pregunta.', 'Tôi có một câu hỏi.', 'มีคำถามค่ะ / ครับ', 'Saya punya pertanyaan.'),
      (21, 'Just a moment, please.', '잠시만 기다려 주세요.', '少々お待ちください。', '请稍等。', 'Un momento, por favor.', 'Vui lòng đợi một chút.', 'กรุณารอสักครู่', 'Tolong tunggu sebentar.'),
      (22, 'That sounds good.', '좋아요.', 'いいですね。', '听起来不错。', 'Me parece bien.', 'Nghe hay đấy.', 'ฟังดูดีนะ', 'Kedengarannya bagus.'),
      (23, 'No problem.', '괜찮아요.', '大丈夫です。', '没问题。', 'No hay problema.', 'Không có gì.', 'ไม่มีปัญหา', 'Tidak masalah.'),
      (24, 'Have a nice day.', '좋은 하루 보내세요.', '良い一日を。', '祝你今天愉快。', 'Que tengas un buen día.', 'Chúc bạn một ngày tốt lành.', 'ขอให้เป็นวันที่ดี', 'Semoga hari Anda menyenangkan.')
    ) AS phrases(position, phrase, ko, ja, zh, es, vi, th, id);

    v_result := public.import_official_deck(
      'starter/daily-english/' || v_pack.lang, md5(v_cards::text),
      jsonb_build_object(
        'name', v_pack.title, 'description', v_pack.description, 'source_file', v_source_file,
        'source_language', 'en', 'target_language', v_pack.lang, 'learning_language', 'en',
        'native_languages', ARRAY[v_pack.lang, 'en'], 'category', 'language', 'icon', '💬',
        'template_id', '11111111-1111-1111-1111-111111111111',
        'tags', ARRAY['starter_pack', 'official', 'category:everyday', 'level:daily-english-start', 'source:en', 'target:' || v_pack.lang]
      ),
      v_cards
    );
    UPDATE public.decks SET study_level = 'beginner' WHERE id = (v_result->>'deck_id')::uuid;
    UPDATE public.marketplace_listings SET study_level = 'beginner' WHERE deck_id = (v_result->>'deck_id')::uuid;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
