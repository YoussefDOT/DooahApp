# Codex review brief (one lecture)

Read `REVIEW_BRIEF.md` first: its formats, rules and build step all apply, **with these differences for you**:

1. **Quran text**: get it ONLY with `./quran.sh <surah>:<ayah>[-<ayah>]` (quran.com API, Uthmani Hafs). Copy the output exactly into the `@quran` entry (you may copy only the part he quotes). Never type an ayah from memory. If you are unsure which ayah he means, leave it as speech and add a note.
2. **Hadith**: you cannot open sunnah.com. For every hadith he quotes, write an UNVERIFIED entry:
   `<i>[-<j>]<TAB>@hadith?<TAB><best-guess ref, e.g. صحيح البخاري ٦٤١٢><TAB><best-guess url, e.g. https://sunnah.com/bukhari:6412, or -><TAB><the sheikh's words exactly as you corrected them>`
   A Claude reviewer will verify these on sunnah.com afterwards. Build with `ALLOW_PENDING=1 python3 review-build.py <id>` (it treats `@hadith?` as speech for now).
3. You do not need the quran.ai MCP or a browser. Do not install anything. Do not edit any file except your two outputs.

## Writing style — read carefully, this is the most important part
This is for Egyptian students of a dawah association. The texts must sound like a careful Azhari student wrote them, **not like an AI**.

**Transcript (`fixed.txt`)**
- It is the sheikh's speech. Keep his exact words, his Egyptian colloquial, his repetitions, his questions to the audience («إيه؟»، «تمام؟»، «يبقى إذن…»). Do NOT convert to فصحى, do NOT tidy, shorten, merge ideas, or "improve" sentences. Only fix words Whisper mis-heard and add light punctuation.
- When he **reads from the book** (the matn, the author's text, or the book's footnotes), put exactly what he reads between «» so students can see where the book ends and his explanation begins. Do this every time he reads.
- Write unclear audio as «…».
- Spell colloquial words the normal Egyptian way: «إزاي»، «دلوقتي»، «عشان»، «كده»، «إحنا»، «إذًا»، «مش»، «حاجة».

**Summary, key points, chapters, mind map, glossary, quiz (`review.json`)** — فصحى, plain and concrete:
- Say *what he actually taught*: the rulings, the definitions, the ayat and ahadith he used, his examples and stories, by name. Every sentence must contain a fact from this lesson. If a sentence could be pasted into any other lecture, delete it.
- Start the summary directly with the content, e.g. «شرح الشيخ حسن الباب الأول من كتاب الطهارة: أقسام المياه الثلاثة…». Not «يتناول هذا الدرس…».
- **Forbidden phrases** (never use them): يسلط الضوء، يستعرض، رحلة، نستكشف، في هذا الدرس الماتع/القيم، بشكل عام، بشكل مفصل، تجدر الإشارة، من المهم أن، لا شك أن، يُعدّ من أهم، في الختام، وختامًا، الجدير بالذكر، بأسلوب شيق، يأخذنا، يغوص، محوري، جوهري، شامل ومتكامل، إثراء، رحلة إيمانية.
- No emojis, no English, no markdown inside values, no exclamation marks, no rhetorical questions in the summary.
- Chapter titles: 2–6 words naming the topic («أقسام المياه»، «حكم سؤر الهرة»), not slogans («أهمية الطهارة في حياتنا»).
- Key points (فوائد): one short sentence each, a rule or lesson he stated («الماء الطهور هو الباقي على أصل خلقته.»).
- Quiz: about facts he taught; all 4 options plausible and of similar length; vary the correct position (the build checks this).

**Good vs bad (summary opening)**
- ✗ «يسلط هذا الدرس الضوء على أهمية الطهارة في الإسلام، ويأخذنا في رحلة شيقة لاستكشاف أحكام المياه.»
- ✓ «شرح الشيخ حسن أقسام المياه: الطهور والطاهر والنجس، وبيّن أن الماء لا ينجس إلا بتغير لونه أو طعمه أو ريحه، واستدل بحديث القلتين، ثم ذكر حكم سؤر الهرة والكلب.»

## Finish
Run the build until it prints ✓. Your last message: the ✓ line, the title, the number of `@hadith?` entries, and the notes list.
