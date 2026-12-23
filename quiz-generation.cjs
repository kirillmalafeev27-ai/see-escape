const questionPool = Object.create(null);
const audioQuestionPool = Object.create(null);
const ttsAudioCache = new Map();
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_MODELS = 'gpt-6-luna';
const AI_MODELS_SOURCE =
  process.env.AI_MODELS ||
  process.env.AITUNNEL_MODELS ||
  process.env.OPENAI_MODELS ||
  process.env.AI_MODEL ||
  process.env.AITUNNEL_MODEL ||
  process.env.OPENAI_MODEL ||
  DEFAULT_MODELS;
const AITUNNEL_MODELS = AI_MODELS_SOURCE
  .split(',')
  .map((model) => model.trim())
  .filter(Boolean);

const ELEVENLABS_API_KEY =
  process.env.ELEVENLABS_API_KEY ||
  process.env.ELEVEN_API_KEY ||
  process.env.ELEVENLABS_KEY ||
  process.env.ELEVENLABS_API_TOKEN ||
  '';
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';
const ELEVENLABS_MODEL_ID = process.env.ELEVENLABS_MODEL_ID || process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';
const TTS_CACHE_LIMIT = Number(process.env.TTS_CACHE_LIMIT || 180);
const TTS_DISK_CACHE_DIR = process.env.TTS_CACHE_DIR || path.join(os.tmpdir(), 'see-escape-tts-cache');
const AI_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS || 90_000);
const TTS_TIMEOUT_MS = Number(process.env.TTS_TIMEOUT_MS || 30_000);

const TOPIC_RULES = {
  'Infinitiv mit zu': `Verwende NUR Verben, die "zu + Infinitiv" verlangen: versuchen, beginnen, anfangen, aufhören, vorhaben, hoffen, vergessen, planen, sich freuen, Lust haben, Es ist wichtig/möglich/schwer... NIEMALS Modalverben (können, müssen, sollen, wollen, dürfen, mögen) — diese stehen mit Infinitiv OHNE "zu"! Richtig: "Er versucht, den Bahnhof zu finden." | Falsch: "Er kann den Bahnhof zu finden."`,

  'Modalverben': `Modalverben: können, müssen, sollen, wollen, dürfen, mögen/möchten. Modalverb auf Position 2, Infinitiv am Satzende OHNE "zu"! Richtig: "Er kann den Bahnhof finden." | Falsch: "Er kann den Bahnhof zu finden."`,

  'Perfekt': `sein + Partizip II bei: Bewegungsverben (gehen→ist gegangen, fahren→ist gefahren, kommen→ist gekommen, fliegen→ist geflogen, laufen→ist gelaufen), Zustandsänderung (einschlafen→ist eingeschlafen, aufwachen, sterben, werden, bleiben). haben + Partizip II bei ALLEN anderen Verben (machen→hat gemacht, essen→hat gegessen, lesen→hat gelesen). Partizip II: ge-...-t (regelmäßig: gemacht, gekauft), ge-...-en (unregelmäßig: gegangen, geschrieben). Verben auf -ieren: KEIN ge- (studiert, telefoniert). Trennbare: ge- zwischen Präfix und Stamm (ein·ge·kauft, auf·ge·standen). Untrennbare (be-, er-, ver-, ent-, zer-, emp-, miss-): KEIN ge- (besucht, verstanden, erzählt).`,

  'Präteritum': `Regelmäßig: Stamm + -te/-test/-te/-ten/-tet/-ten (machte, sagtest). Unregelmäßig: Stammvokalwechsel OHNE -te (gehen→ging, sehen→sah, nehmen→nahm, schreiben→schrieb, lesen→las, sprechen→sprach). Mischverben: Vokalwechsel + -te (bringen→brachte, denken→dachte, kennen→kannte, wissen→wusste).`,

  'Dativ': `Dativpräpositionen: mit, nach, bei, seit, von, zu, aus, gegenüber, ab. Dativverben: helfen, danken, gehören, gefallen, schmecken, passen, gratulieren, antworten, folgen. Formen: dem (m/n), der (f), den + -n (Pl). ein→einem (m/n), eine→einer (f).`,

  'Akkusativ': `Akkusativpräpositionen: durch, für, gegen, ohne, um. Formen: den (m), die (f), das (n), die (Pl). ein→einen (m), eine (f), ein (n). Transitive Verben: sehen, kaufen, essen, trinken, lesen, schreiben, brauchen, haben, finden.`,

  'Genitiv': `Genitivpräpositionen: wegen, trotz, während, innerhalb, außerhalb, statt/anstatt. Maskulin/Neutrum: des/eines + Nomen mit -(e)s (des Mannes, eines Kindes). Feminin: der/einer + Nomen OHNE Endung (der Frau, einer Studentin). Plural: der + Nomen OHNE Endung (der Kinder).`,

  'Adjektivdeklination': `Nach bestimmtem Artikel (der/die/das): -e (Nom. Sg. alle Genera), -en (alle anderen Fälle). Nach unbestimmtem Artikel (ein/kein/mein): -er (Nom.m), -es (Nom./Akk.n), -e (Nom./Akk.f), -en (alle anderen). Ohne Artikel: starke Endungen — Signalendungen des bestimmten Artikels: -er (m.Nom), -e (f.Nom/Akk), -es (n.Nom/Akk), -en (Dat/Gen), -em (m/n.Dat). Richtig: "ein alter Mann" (m.Nom), "mit dem alten Mann" (m.Dat) | Falsch: "ein alten Mann", "mit dem alter Mann"`,

  'Wechselpräpositionen': `an, auf, hinter, in, neben, über, unter, vor, zwischen. Wohin? (Bewegung/Richtung) → Akkusativ: "Ich stelle das Buch auf den Tisch." (stellen, legen, setzen, hängen) Wo? (Position/Ort) → Dativ: "Das Buch steht auf dem Tisch." (stehen, liegen, sitzen, hängen)`,

  'Negation': `"nicht" verneint: Verben, Adjektive, Adverbien, Präpositionalphrasen. Position: vor dem verneinten Element. "kein/keine/keinen/keinem/keiner" ersetzt unbestimmten Artikel oder Nullartikel + Nomen. Richtig: "Ich habe kein Auto." | Falsch: "Ich habe nicht Auto." Richtig: "Ich komme nicht aus Berlin." | Falsch: "Ich komme kein aus Berlin."`,

  'Wortstellung im Hauptsatz': `Finites Verb IMMER auf Position 2! Inversion bei Adverb/Objekt auf Pos.1: Verb Pos.2, Subjekt Pos.3. Richtig: "Gestern ging ich ins Kino." | Falsch: "Gestern ich ging ins Kino."`,

  'Wortstellung im Nebensatz': `Nach Konjunktion (weil, dass, wenn, ob, als, nachdem, obwohl): finites Verb am SATZENDE. Richtig: "Ich weiß, dass er morgen kommt." | Falsch: "Ich weiß, dass er kommt morgen." Perfekt im Nebensatz: "..., weil er nach Hause gegangen ist." (Hilfsverb am Ende!)`,

  'dass-Sätze': `"dass" + Nebensatzwortstellung (Verb am Ende). Richtig: "Ich glaube, dass er recht hat." | Falsch: "Ich glaube, dass er hat recht."`,

  'weil-Sätze': `"weil" + Nebensatzwortstellung (Verb am Ende). Richtig: "Ich bleibe zu Hause, weil ich krank bin." | Falsch: "Ich bleibe zu Hause, weil ich bin krank."`,

  'wenn-Sätze': `"wenn" + Verb am Ende. Hauptsatz nach wenn-Satz: Verb auf Position 1. Richtig: "Wenn es regnet, bleibe ich zu Hause." | Falsch: "Wenn es regnet, ich bleibe zu Hause."`,

  'Relativsätze': `Relativpronomen: Genus/Numerus vom BEZUGSWORT, aber Kasus von der FUNKTION im Nebensatz! Bestimme den Kasus: Was ist die Rolle des Relativpronomens im Nebensatz? Subjekt→Nom, direktes Objekt→Akk, indirektes Objekt→Dat. Nom: der/die/das/die. Akk: den/die/das/die. Dat: dem/der/dem/denen. Gen: dessen/deren. Richtig: "Der Turm, den man sehen kann" (Akk! weil: man sieht DEN Turm). Falsch: "Der Turm, dem man sehen kann." Richtig: "Der Mann, dem ich helfe" (Dat! weil: ich helfe DEM Mann). Verb am Ende des Relativsatzes!`,

  'Konjunktiv II': `Irreale Wünsche, höfliche Bitten, Ratschläge. würde + Infinitiv (Standard). Eigene Formen: wäre, hätte, könnte, müsste, sollte, dürfte, wüsste, käme, ginge, bräuchte. Richtig: "Wenn ich reich wäre, würde ich reisen." | Falsch: "Wenn ich reich würde sein..."`,

  'Passiv': `Vorgangspassiv: werden + Partizip II. "Das Buch wird gelesen." Zustandspassiv: sein + Partizip II. "Das Fenster ist geöffnet." Agens: von + Dativ. Präteritum: wurde + P.II. Perfekt: ist + P.II + worden.`,

  'Präsens': `Konjugation: -e, -st, -t, -en, -t, -en. Stammvokalwechsel (2./3. Sg.): e→i (sprechen→spricht, helfen→hilft), e→ie (lesen→liest, sehen→sieht), a→ä (fahren→fährt, schlafen→schläft). Verben auf -ten/-den: Bindevokal -e- (du arbeitest, er arbeitet).`,

  'Verben mit Vokalwechsel': `Starke Verben wechseln im PRÄSENS den Stammvokal, aber NUR in der 2. und 3. Person Singular (du, er/sie/es). Bei ich, wir, ihr, sie/Sie bleibt der Stamm unverändert.
e→i: sprechen→du sprichst, er spricht | helfen→du hilfst, er hilft | geben→du gibst, er gibt | nehmen→du nimmst, er nimmt | essen→du isst, er isst | treffen→du triffst, er trifft | vergessen→du vergisst, er vergisst | werfen→er wirft | sterben→er stirbt | brechen→er bricht.
e→ie: lesen→du liest, er liest | sehen→du siehst, er sieht | empfehlen→du empfiehlst, er empfiehlt | stehlen→er stiehlt | geschehen→es geschieht.
a→ä: fahren→du fährst, er fährt | schlafen→du schläfst, er schläft | tragen→du trägst, er trägt | halten→du hältst, er hält | fallen→er fällt | gefallen→es gefällt | lassen→du lässt, er lässt | waschen→er wäscht | raten→er rät | backen→er bäckt.
au→äu: laufen→du läufst, er läuft. o→ö: stoßen→du stößt, er stößt.
Falsch: "ich spriche" (richtig: ich spreche), "wir fähren" (richtig: wir fahren), "ihr nimmt" (richtig: ihr nehmt), "sie siehen" (richtig: sie sehen).
Imperativ du: e→i/ie BLEIBT, ohne -e und ohne Pronomen — "Sprich!", "Lies!", "Nimm!", "Gib!". a→ä fällt WEG — "Fahr!", "Schlaf!", "Trag!" (nicht "Fähr!").
Modalverben sowie Präteritum- und Partizipformen gehören NICHT zu diesem Thema.
AUFGABENDESIGN: Das Subjekt steht IMMER in der 2. oder 3. Person Singular — nur dort ist der Wechsel sichtbar; ein Satz mit "ich" oder "wir" prüft das Thema nicht. Die Lücke prüft AUSSCHLIESSLICH den Stammvokal: alle Optionen tragen dasselbe Verb in derselben Person und mit derselben, korrekten Personalendung und unterscheiden sich NUR im Vokal. Richtig: "Du ___ viel zu schnell." mit den Optionen "fährst / fahrst / fuhrst / führst". Richtig: "Er ___ jeden Abend mit dem Kapitän." mit den Optionen "spricht / sprecht / spracht / sprächt". Falsch, weil die Endung die Lösung verrät: "Du ___ den Koffer." mit den Optionen "trägst / tragt / trage / trugen".`,

  'Futur I': `werden + Infinitiv. werden: werde, wirst, wird, werden, werdet, werden. Richtig: "Ich werde morgen kommen." | Falsch: "Ich werde morgen zu kommen."`,

  'Imperativ': `du: Stamm (+e optional): "Komm!", "Mach!". e→i/ie bleibt: "Sprich!", "Lies!", "Nimm!" (KEIN -st, KEIN Pronomen). a→ä fällt weg: "Fahr!" (nicht "Fähr!"). ihr: wie Präsens ohne "ihr": "Kommt!", "Lest!". Sie: Infinitiv + Sie: "Kommen Sie!", "Lesen Sie!"`,

  'Artikel': `Bestimmt: der (m), die (f), das (n), die (Pl). Unbestimmt: ein (m/n), eine (f). Genus-Regeln: -ung/-heit/-keit/-schaft/-tion/-tät → die. -chen/-lein → das. -er/-ling → oft der.`,

  'Reflexive Verben': `Reflexivpronomen Akkusativ: mich, dich, sich, uns, euch, sich. Dativ: mir, dir, sich, uns, euch, sich — Dativ nur, wenn zusätzlich ein Akkusativobjekt im Satz steht: "Ich wasche mich." (Akk) aber "Ich wasche mir die Hände." (Dat). AUFGABENBAU — verbindlich: Die Lücke ___ steht AUSSCHLIESSLICH für das Reflexivpronomen; das Verb steht bereits fertig konjugiert im Satz. Alle vier Optionen sind nackte Reflexivpronomen (mich, dich, sich, uns, euch, mir, dir) und unterscheiden sich NUR im Pronomen. Setze niemals die Verbform mit in die Optionen: sonst erschließt der Lerner die Lösung über die Konjugation und muss das Thema gar nicht kennen. Falsch, viel zu leicht: "Wir ___ heute Abend im Park." mit den Optionen "treffen uns / treffen sich / trifft euch / trefft uns" — hier verrät schon "wir" die Verbform. Richtig: "Wir treffen ___ heute Abend im Park." mit den Optionen "uns / sich / euch / mich". Richtig für den Dativ: "Ich putze ___ nach dem Essen die Zähne." mit den Optionen "mir / mich / sich / dir". Die falschen Pronomen müssen aus derselben Reihe stammen (andere Person oder anderer Kasus), nicht aus einer anderen Wortart. Echte reflexive Verben verwenden: sich freuen, sich interessieren, sich treffen, sich waschen, sich anziehen, sich beeilen, sich erinnern, sich vorstellen, sich setzen, sich fühlen, sich ärgern, sich entschuldigen.`,

  'Pronomen in Akkusativ': `Personalpronomen im Akkusativ: ich→mich, du→dich, er→ihn, sie→sie, es→es, wir→uns, ihr→euch, sie/Sie→sie/Sie. Sichtbar vom Nominativ unterscheiden sich nur mich, dich, ihn.
Akkusativ steht nach transitiven Verben (sehen, kennen, fragen, besuchen, brauchen, verstehen, anrufen, treffen, einladen, abholen, suchen, finden, lieben, vergessen) und nach den Akkusativpräpositionen durch, für, gegen, ohne, um, bis, entlang: "ohne mich", "für dich", "gegen ihn".
Das Genus folgt dem GRAMMATISCHEN Geschlecht des Bezugsnomens, nicht dem natürlichen: der Tisch → ihn, die Jacke → sie, das Buch → es, das Mädchen → es. Richtig: "Wo ist der Schlüssel? — Ich habe ihn verloren." | "Das Mädchen? Ich kenne es gut."
Akkusativ gegen Dativ entscheidet das Verb: "Ich sehe ihn." (sehen + Akk) | "Ich helfe ihm." (helfen + Dat). Falsch: "Ich sehe ihm.", "Er ruft mir an."
Treffen zwei Pronomen aufeinander, steht der AKKUSATIV VOR dem Dativ: "Ich gebe es ihm." | Falsch: "Ich gebe ihm es." Vor einem Nomen steht das Pronomen zuerst: "Ich gebe es dem Mann."
AUFGABENDESIGN: Der Satz muss beides liefern — das Bezugsnomen für Genus und Numerus, das Verb oder die Präposition für den Kasus. Alle Optionen sind nackte Pronomen derselben Person und unterscheiden sich NUR in Kasus oder Genus; das Verb bleibt in allen Optionen gleich, sonst verrät die Rektion die Lösung. Prüfe Akkusativ gegen Dativ nie an uns oder euch — dort sind beide Kasus gleich. Richtig: "Wo ist der Schlüssel? — Ich habe ___ verloren." mit den Optionen "ihn / ihm / sie / es".`,

  'Pronomen in Dativ': `Personalpronomen im Dativ: ich→mir, du→dir, er→ihm, sie→ihr, es→ihm, wir→uns, ihr→euch, sie→ihnen, Sie→Ihnen (Höflichkeitsform, immer groß).
Dativ steht nach Dativverben ohne Akkusativobjekt (helfen, danken, gefallen, gehören, schmecken, passen, antworten, glauben, folgen, gratulieren, zuhören, vertrauen, begegnen, fehlen, wehtun) und nach den Dativpräpositionen mit, nach, bei, seit, von, zu, aus, gegenüber, ab: "mit mir", "bei ihr", "zu ihnen".
Als indirektes Objekt neben einem Akkusativobjekt: geben, schicken, zeigen, erklären, bringen, kaufen, schenken, sagen, empfehlen, leihen — "Ich schenke ihr das Buch." (ihr = wem?, das Buch = was?).
Richtig: "Das Kleid gefällt mir." | "Der Wagen gehört ihm." | "Kann ich Ihnen helfen?" Falsch: "Ich helfe ihn.", "Das gefällt mich.", "Ich danke dich."
FALLE: "ihr" ist dreideutig — Dativ von "sie" ("Ich helfe ihr."), Nominativ Plural ("Ihr kommt zu spät.") und Possessivartikel ("ihr Buch"). "ihnen" klein = Dativ Plural, "Ihnen" groß = Höflichkeitsform. Der Dativ von "es" lautet "ihm", nicht "es".
Treffen zwei Pronomen aufeinander, steht der AKKUSATIV VOR dem Dativ: "Ich gebe es ihm." | Falsch: "Ich gebe ihm es."
AUFGABENDESIGN: Das Verb oder die Präposition muss den Dativ erzwingen, das Bezugsnomen liefert Genus und Numerus. Alle Optionen sind nackte Pronomen derselben Person und unterscheiden sich NUR in Kasus oder Genus; das Verb bleibt in allen Optionen gleich. Prüfe den Kasus nie an uns oder euch — Akkusativ und Dativ sind dort gleich. Richtig: "Die neue Jacke gefällt ___ sehr." mit den Optionen "ihr / sie / ihn / ihm".`,

  'Nominativ': `Subjekt im Nominativ. Prädikativ nach sein/werden/bleiben ebenfalls Nominativ. Richtig: "Der Mann ist ein guter Lehrer." | Falsch: "Der Mann ist einen guten Lehrer."`,
};

// Глубина рассуждения для gpt-5/gpt-6 (reasoning_effort); 'off' — не передавать. Без неё модель
// рассуждает до предела токенов: отвечает дольше таймаута, а вызов оплачивается целиком.
const AI_REASONING_EFFORT = (() => {
  const value = String(process.env.AI_REASONING_EFFORT ?? 'low').trim().toLowerCase();
  return value && value !== 'off' ? value : null;
})();

// Предохранитель: после AI_MAX_FAILURES платных неудач подряд (таймаут, пустой или нечитаемый
// ответ) сервер перестаёт обращаться к модели на AI_PAUSE_MS, каждая следующая пауза вдвое дольше
// (до 6 ч). Игра в это время берёт встроенные вопросы, а запросы клиента ничего не стоят.
// Раньше клиент просил новую партию на каждом вопросе, и каждый неудачный вызов оплачивался.
const AI_MAX_FAILURES = Math.max(1, Number(process.env.AI_MAX_FAILURES || 3));
const AI_PAUSE_MS = Math.max(0, Number(process.env.AI_PAUSE_MS || 10 * 60_000));
const aiGuard = { failures: 0, pauses: 0, pausedUntil: 0 };

function notePaidFailure(reason) {
  aiGuard.failures += 1;
  if (aiGuard.failures < AI_MAX_FAILURES) return;
  aiGuard.failures = 0;
  aiGuard.pauses += 1;
  const pauseMs = Math.min(AI_PAUSE_MS * 2 ** (aiGuard.pauses - 1), 6 * 60 * 60_000);
  aiGuard.pausedUntil = Date.now() + pauseMs;
  console.warn(`[ai] ${AI_MAX_FAILURES} paid failures in a row (last: ${reason}) — AI paused for ${Math.round(pauseMs / 60_000)} min`);
}

function notePaidSuccess() {
  aiGuard.failures = 0;
  aiGuard.pauses = 0;
}

function aiKey() {
  return process.env.AITUNNEL_API_KEY ||
    process.env.AI_TUNNEL_API_KEY ||
    process.env.AITUNNEL_TOKEN ||
    process.env.OPENAI_API_KEY ||
    process.env.AI_API_KEY ||
    '';
}

function usesAiTunnel() {
  return Boolean(process.env.AITUNNEL_API_KEY || process.env.AI_TUNNEL_API_KEY || process.env.AITUNNEL_TOKEN);
}

function aiBaseUrl() {
  if (process.env.AI_BASE_URL) return process.env.AI_BASE_URL.replace(/\/$/, '');
  if (process.env.OPENAI_BASE_URL) return process.env.OPENAI_BASE_URL.replace(/\/$/, '');
  return usesAiTunnel() ? 'https://api.aitunnel.ru/v1' : 'https://api.openai.com/v1';
}

function aiProvider() {
  if (usesAiTunnel()) return 'aitunnel';
  if (aiKey()) return 'openai-compatible';
  return 'fallback';
}

function fetchWithTimeout(url, options = {}, timeoutMs = 30_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

function isValidQuestion(question) {
  const optionCount = Array.isArray(question?.options) ? question.options.length : 0;
  return Boolean(
    question &&
    typeof question.text === 'string' &&
    typeof question.display === 'string' &&
    Array.isArray(question.options) &&
    optionCount >= 2 &&
    optionCount <= 4 &&
    typeof question.correct === 'number' &&
    question.correct >= 0 &&
    question.correct < optionCount
  );
}

function normalizeAnswerText(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/[„“"']/g, '')
    .trim()
    .toLowerCase();
}

function answerLetterToIndex(letter) {
  return ['A', 'B', 'C', 'D'].indexOf(String(letter || '').trim().toUpperCase());
}

function normalizeTopicKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
    .replace(/Ä/g, 'A').replace(/Ö/g, 'O').replace(/Ü/g, 'U')
    .replace(/ae/gi, 'a').replace(/oe/gi, 'o').replace(/ue/gi, 'u')
    .replace(/saetze/gi, 'satze')
    .replace(/[^a-z0-9]+/gi, '')
    .toLowerCase();
}

function topicRuleFor(grammarTopic) {
  const target = normalizeTopicKey(grammarTopic);
  const entry = Object.entries(TOPIC_RULES).find(([key]) => normalizeTopicKey(key) === target);
  return entry ? entry[1] : '';
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ── Ответ модели: разбор с допуском отклонений от формата ──
// Модели (gpt-6-luna в том числе) пишут задания не всегда «genau so»: с жирным шрифтом и
// заголовками, «Lösungen:» с двоеточием, «1)» вместо «1.», ключом одной строкой. Раньше такой
// ответ — уже оплаченный — целиком уходил в брак.
function normalizeModelText(rawText) {
  return String(rawText || '')
    .replace(/\r/g, '')
    .replace(/^[ \t]*```[^\n]*$/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*•][ \t]+(?=\(?[ABCD][).:]|\d{1,2}[.)]\s)/gim, '')
    .replace(/^[ \t]*Aufgabe[ \t]+(\d{1,2})[ \t]*(?:[:.)][ \t]*|$)/gim, '$1. ')
    .trim();
}

// Начало раздела ответов. Строка «Antworten Sie …» в тексте задания им не считается.
const SOLUTION_MARKER =
  /\n[ \t]*(?:={2,}[ \t]*)?(?:LÖSUNGEN|LOESUNGEN|LÖSUNGSSCHLÜSSEL|LOESUNGSSCHLUESSEL|ANTWORTEN|ANTWORTSCHLÜSSEL|SCHLÜSSEL|SCHLUESSEL|KEYS)\b[ \t]*(?:\([^)\n]*\))?[ \t]*[:=]?[ \t]*(?:={2,})?(?=[ \t]*(?:\n|$|\d))/i;
// «1: A = текст», «1. B) текст», «1 – C».
const KEY_LINE =
  /(?:^|\n)\s*(\d{1,2})\s*[.):=\-–—]\s*\(?([ABCD])\b\)?(?:\s*[=:\-–—]?\s*(.+?))?\s*(?=\n|$)/gi;
// «1-A, 2-C, 3-B» одной строкой.
const KEY_COMPACT = /(\d{1,2})\s*[.):=\-–—]\s*\(?([ABCD])\b/gi;
// Решение в самом задании: «Lösung: C», «Richtige Antwort: B) текст». «Antwort: — Ja» — реплика.
const INLINE_KEY =
  /^(?:Lösung|Loesung|Richtige Antwort|Antwort)\s*:\s*\(?([ABCD])\b\)?(?:\s*[=:\-–—]?\s*(.+))?$/i;

function makeAnswerKey(letter, answer) {
  const index = answerLetterToIndex(letter);
  if (index < 0) return null;
  const answerText = String(answer || '').replace(/^\(?[ABCD]\)\s*/i, '').trim();
  return { index, answerText: /^[,;]/.test(answerText) ? '' : answerText };
}

function readAnswerKeys(keysText) {
  const keyMap = new Map();
  for (const match of keysText.matchAll(KEY_LINE)) {
    const key = makeAnswerKey(match[2], match[3]);
    if (Number(match[1]) > 0 && key) keyMap.set(Number(match[1]), key);
  }
  for (const match of keysText.matchAll(KEY_COMPACT)) {
    const key = makeAnswerKey(match[2], '');
    if (Number(match[1]) > 0 && key && !keyMap.has(Number(match[1]))) keyMap.set(Number(match[1]), key);
  }
  return keyMap;
}

function inlineAnswerKey(lines) {
  for (const line of lines) {
    const match = line.match(INLINE_KEY);
    if (match) return makeAnswerKey(match[1], match[2]);
  }
  return null;
}

// Начало ответа модели одной строкой — для журнала и ответа API.
function answerSnippet(text, max = 1200) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}


function parseSyntheticQuestions(rawText, expectedCount) {
  const text = normalizeModelText(rawText);
  const solutionMarker = text.match(SOLUTION_MARKER);
  // Без раздела ответов задания всё равно разбираются: ответ может стоять в задании.
  const markerAt = solutionMarker ? solutionMarker.index : text.length;

  const tasksText = text.slice(0, markerAt).replace(/^\s*(?:={2,}\s*)?AUFGABEN\b[ \t]*:?(?:\s*={2,})?\s*/i, '').trim();
  const keysText = (solutionMarker ? text.slice(markerAt + solutionMarker[0].length) : '').trim();
  const keyMap = readAnswerKeys(keysText);

  const blocks = tasksText
    .split(/\n(?=\s*\d{1,2}[.)]\s+)/)
    .map((block) => block.trim())
    .filter(Boolean);

  const parsed = [];
  for (const block of blocks) {
    const numberMatch = block.match(/^\s*(\d{1,2})[.)]\s*(.*)$/m);
    if (!numberMatch) continue;

    const number = Number(numberMatch[1]);
    let key = keyMap.get(number) || null;

    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    const optionLines = [];
    const bodyLines = [];
    for (const line of lines) {
      const optionMatch = line.match(/^\(?([ABCD])[).:]\s*(.+)$/i);
      if (optionMatch) {
        optionLines.push({
          label: optionMatch[1].toUpperCase(),
          value: optionMatch[2].trim(),
        });
      } else if (!/^\d{1,2}[.)]\s*$/.test(line)) {
        bodyLines.push(line.replace(/^\d{1,2}[.)]\s*/, '').trim());
      }
    }

    if (!key) key = inlineAnswerKey(bodyLines);
    if (!key) continue;

    if (optionLines.length < 2 || optionLines.length > 4) continue;
    const expectedLabels = ['A', 'B', 'C', 'D'].slice(0, optionLines.length);
    const orderedOptions = expectedLabels.map((label) => optionLines.find((option) => option.label === label)?.value || '');
    if (orderedOptions.some((option) => !option)) continue;
    if (key.index >= orderedOptions.length) continue;
    if (new Set(orderedOptions.map(normalizeAnswerText)).size !== orderedOptions.length) continue;

    if (key.answerText) {
      const keyText = normalizeAnswerText(key.answerText);
      const optionText = normalizeAnswerText(orderedOptions[key.index]);
      if (keyText && keyText !== optionText) continue;
    }

    const instructionLine = bodyLines.find((line) => /^Anweisung\s*:/i.test(line));
    const displayLine = bodyLines.find((line) => /^(Satz|Aufgabe|Wörter|Woerter)\s*:/i.test(line));
    const instruction = instructionLine
      ? instructionLine.replace(/^Anweisung\s*:\s*/i, '').trim()
      : 'Выбери правильный вариант.';
    const display = displayLine
      ? displayLine.replace(/^(Satz|Aufgabe|Wörter|Woerter)\s*:\s*/i, '').trim()
      : bodyLines.filter((line) => !/^Anweisung\s*:/i.test(line))[0];

    const question = {
      text: instruction,
      display,
      options: orderedOptions,
      correct: key.index,
    };

    if (isValidQuestion(question)) parsed.push(question);
    if (parsed.length >= expectedCount) break;
  }

  return parsed;
}

function parseJsonQuestions(rawText) {
  const text = String(rawText || '').trim();
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  const jsonStr = jsonMatch ? jsonMatch[0] : text;
  const parsed = JSON.parse(jsonStr);
  return Array.isArray(parsed) ? parsed.filter(isValidQuestion) : [];
}

function stripOuterQuotes(value) {
  return String(value || '')
    .replace(/^[\s"'`«»„“”]+|[\s"'`«»„“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAudioPairs(rawText, expectedCount) {
  const text = String(rawText || '')
    .replace(/\r/g, '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, ''))
    .trim();
  const chunks = text
    .split(/\n+|(?=\s*\d{1,2}[\).]\s+)/)
    .map((line) => line.trim())
    .filter(Boolean);

  const parsed = [];
  const seen = new Set();
  for (const chunk of chunks) {
    const line = chunk.replace(/^\s*(?:[-*•]\s*)?(?:\d{1,2}[\).:-]\s*)?/, '').trim();
    if (!line || /^(paare|pairs|sätze|saetze|sentences|antworten|translations)/i.test(line)) continue;

    let match = line.match(/^(?:DE|Deutsch|Original)\s*:\s*(.+?)\s*(?:RU|Russisch|Russian|Русский|Перевод)\s*:\s*(.+)$/i);
    if (!match) match = line.match(/^(.+?)\s*(?:—|–|->|=>|\|)\s*(.+)$/);
    if (!match) match = line.match(/^(.+?)\s+-\s+(.+)$/);
    if (!match) match = line.match(/^(.+?)\s*:\s*(.+)$/);
    if (!match) continue;

    const de = stripOuterQuotes(match[1]);
    const ru = stripOuterQuotes(match[2]);
    if (!de || !ru) continue;
    if (/[А-Яа-яЁё]/.test(de)) continue;
    if (!/[А-Яа-яЁё]/.test(ru)) continue;
    if (de.length < 8 || ru.length < 8 || de.length > 220 || ru.length > 220) continue;

    const key = normalizeAnswerText(de);
    if (seen.has(key)) continue;
    seen.add(key);
    parsed.push({ de, ru });
    if (parsed.length >= expectedCount) break;
  }
  return parsed;
}

function buildRussianDistractors(correct, allPairs) {
  const base = stripOuterQuotes(correct).replace(/\s+/g, ' ');
  const normalizedCorrect = normalizeAnswerText(base);
  const options = [];
  const add = (value) => {
    const option = stripOuterQuotes(value).replace(/\s+/g, ' ');
    if (!option) return;
    const norm = normalizeAnswerText(option);
    if (!norm || norm === normalizedCorrect) return;
    if (options.some((existing) => normalizeAnswerText(existing) === norm)) return;
    options.push(option);
  };

  const swaps = [
    ['может', 'должен'], ['должен', 'может'], ['могу', 'должен'],
    ['покупаю', 'продаю'], ['купить', 'продать'], ['купил', 'продал'],
    ['прибывает', 'отправляется'], ['пришел', 'ушел'], ['пришла', 'ушла'],
    ['оставил', 'положил'], ['оставила', 'положила'], ['стоит', 'лежит'],
    ['лежит', 'стоит'], ['поставил', 'положил'], ['положил', 'поставил'],
    ['знаю', 'умею'], ['умею', 'знаю'], ['получил', 'стал'],
    ['к врачу', 'в аптеку'], ['в аптеку', 'к врачу'], ['на столе', 'в столе'],
    ['в городе', 'за городом'], ['к станции', 'на станции'], ['на станции', 'к станции'],
  ];

  for (const [from, to] of swaps) {
    const re = new RegExp(`(^|[\\s,.;:!?("«])(${from})(?=$|[\\s,.;:!?)"»])`, 'iu');
    if (re.test(base)) add(base.replace(re, `$1${to}`));
  }

  const neighbors = (allPairs || [])
    .map((pair) => pair.ru)
    .filter(Boolean)
    .sort((a, b) => Math.abs(a.length - base.length) - Math.abs(b.length - base.length));
  for (const neighbor of neighbors) add(neighbor);

  return options.slice(0, 3);
}

function formatAudioQuestion(pair, allPairs, level, lexicalTopic) {
  const distractors = buildRussianDistractors(pair.ru, allPairs);
  if (distractors.length < 3) return null;
  const correctAnswer = stripOuterQuotes(pair.ru);
  const options = shuffle([correctAnswer, ...distractors]).slice(0, 4);
  const correct = options.findIndex((option) => normalizeAnswerText(option) === normalizeAnswerText(correctAnswer));
  if (correct < 0) return null;
  if (new Set(options.map(normalizeAnswerText)).size !== 4) return null;

  return {
    mode: 'audio',
    level,
    topic: lexicalTopic || 'Audio',
    text: 'Прослушай немецкое предложение и выбери точный русский перевод.',
    display: 'Немецкая фраза звучит вслух. Выбери перевод на грибе.',
    audioText: pair.de,
    options,
    correct,
  };
}

function normalizeAudioQuestion(raw, level, lexicalTopic) {
  if (!raw || typeof raw !== 'object') return null;
  const audioText = stripOuterQuotes(raw.audioText || raw.audio || raw.de || raw.satz || raw.sentence);
  if (!audioText || /[А-Яа-яЁё]/.test(audioText)) return null;

  const options = Array.isArray(raw.options)
    ? raw.options.map((option) => stripOuterQuotes(option)).filter(Boolean)
    : [];
  if (options.length !== 4 || options.some((option) => !/[А-Яа-яЁё]/.test(option))) return null;

  let correct = typeof raw.correct === 'number' ? raw.correct : Number.NaN;
  if (!Number.isInteger(correct)) correct = answerLetterToIndex(raw.correct);
  if (correct < 0 && raw.correctAnswer) {
    const correctAnswer = normalizeAnswerText(raw.correctAnswer);
    correct = options.findIndex((option) => normalizeAnswerText(option) === correctAnswer);
  }
  if (!Number.isInteger(correct) || correct < 0 || correct > 3) return null;
  if (new Set(options.map(normalizeAnswerText)).size !== 4) return null;

  const question = {
    mode: 'audio',
    level,
    topic: lexicalTopic || 'Audio',
    text: raw.text || 'Прослушай немецкое предложение и выбери точный русский перевод.',
    display: raw.display || 'Немецкая фраза звучит вслух. Выбери перевод на грибе.',
    audioText,
    options,
    correct,
  };
  return isValidQuestion(question) ? question : null;
}

function parseJsonAudioQuestions(rawText, expectedCount, level, lexicalTopic) {
  const text = String(rawText || '').trim();
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  const jsonStr = jsonMatch ? jsonMatch[0] : text;
  const parsed = JSON.parse(jsonStr);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item) => normalizeAudioQuestion(item, level, lexicalTopic))
    .filter(Boolean)
    .slice(0, expectedCount);
}

function taskTypeSystemPrompt(grammarTopic, isWortstellung) {
  if (isWortstellung) return '';

  return `Du erstellst Uebungen zum Thema "${grammarTopic}" und mischst dabei bewusst verschiedene Aufgabenarten,
damit der Lerner die Regel wirklich anwendet und nicht nur ein Muster wiedererkennt.
Nutze gemischt genau diese Aufgabenarten:
1. Einsetzen mit Hinweis: Luecke plus Grundform in Klammern, z.B. "Er ___ jeden Morgen die Zeitung. (lesen)".
2. Richtige Variante waehlen: eine Luecke und drei oder vier kurze Optionen.
3. Umformen: ein vollstaendiger Satz als Aufgabe und vier ausgeschriebene Satzvarianten in der geforderten Form.
4. Satz bauen: Woerter oder Satzteile durcheinander und vier komplette Satzvarianten.
5. Fehler finden: ein Satz mit hoechstens einem Fehler; Optionen nur "Ja" und "Nein".
Alle Aufgaben muessen natuerlich, eindeutig loesbar und fuer DaF-Lernende fair sein.`;
}

function taskTypeRules(grammarTopic, isWortstellung) {
  if (isWortstellung) return '';

  return `
Aufgabenarten - mische sie ueber die ganze Serie moeglichst gleichmaessig:
  1. Einsetzen mit Hinweis: Satz mit ___ und der Grundform in Klammern; 4 Optionen.
  2. Richtige Variante waehlen: eine Luecke ohne Hinweis; 3 oder 4 Optionen.
  3. Umformen: Die Aufgabe-Zeile ist ein vollstaendiger Satz, die Anweisung nennt die Zielform; 4 ausgeschriebene Satzvarianten.
  4. Satz bauen: Die Aufgabe-Zeile enthaelt Woerter/Phrasen durcheinander, getrennt durch " / "; 4 komplette Satzvarianten.
  5. Fehler finden: Die Aufgabe-Zeile ist ein fertiger Satz, die Anweisung lautet "Ist der Satz richtig?"; genau 2 Optionen: A) Ja  B) Nein. Etwa jede zweite dieser Aufgaben ist tatsaechlich korrekt, damit "Nein" nicht immer stimmt.
- Die Anweisung-Zeile beschreibt die jeweilige Aufgabenart konkret; sie ist nicht bei allen Aufgaben gleich.
- Die Aufgabenarten 3 bis 5 kommen ohne ___ aus; nur die Arten 1 und 2 enthalten eine Luecke.
- Auch bei den Arten 3 und 4 unterscheiden sich die Satzvarianten NUR in dem Merkmal, das "${grammarTopic}" prueft.
`;
}

function buildSyntheticPrompt({ level, lexicalTopic, grammarTopic, isWortstellung, questionsCount, exclude, topicRule }) {
  const ruleBlock = topicRule ? `\nSpezifische Regel fuer "${grammarTopic}":\n${topicRule}\n` : '';
  const excludeBlock = exclude && exclude.length
    ? `\nVerwende diese Saetze nicht erneut: ${exclude.slice(-10).map((item) => `"${item}"`).join(', ')}\n`
    : '';
  const taskTypeBlock = taskTypeRules(grammarTopic, isWortstellung);
  const kind = isWortstellung
    ? 'Wortstellungsuebungen. Die Aufgabe-Zeile enthaelt durcheinander gebrachte Woerter oder Satzteile.'
    : 'Gemischte Uebungen. Die Aufgabe-Zeile ist je nach Aufgabenart ein Satz mit genau einer Luecke ___, ein vollstaendiger Satz oder eine Wortkette.';

  return `Du bist ein erfahrener DaF-Lehrer und erstellst Multiple-Choice-Uebungen.

Erstelle genau ${questionsCount} deutsche Grammatikuebungen.
Niveau: ${level}. Verwende keine Grammatik und keinen Wortschatz ueber ${level}.
Grammatikthema: ${grammarTopic}.
Lexikalisches Thema: ${lexicalTopic || 'frei'}.
Uebungstyp: ${kind}
${ruleBlock}${taskTypeBlock}${excludeBlock}
Qualitaetsregeln:
1. Jede Aufgabe hat zwei bis vier Antwortmoeglichkeiten A, B, C, D. Verwende vier Optionen, ausser eine Aufgabenart verlangt ausdruecklich Ja/Nein.
2. Genau eine Antwort ist grammatisch korrekt.
3. Die falschen Antworten sind plausibel, aber eindeutig falsch.
4. Alle Optionen einer Aufgabe gehoeren zur selben Kategorie und unterscheiden sich NUR in dem Merkmal, das "${grammarTopic}" prueft. Baue nie zwei Fehler in eine Option (etwa falsche Verbform UND falsches Pronomen): sonst kann der Lerner die Loesung ueber das zweite Merkmal erraten, ohne das Thema zu beherrschen.
5. Alles, was nicht geprueft wird, steht fertig in der Aufgabe und nicht in den Optionen. Eine Luecke ___ deckt genau das geprüfte Element ab, nicht mehr.
6. Die richtige Antwort muss absolut korrekt sein. Wenn du unsicher bist, formuliere die Aufgabe neu.
7. Pruefe jede Aufgabe gegen Regel 4: Waere sie auch ohne Kenntnis von "${grammarTopic}" loesbar, schreibe sie neu.
8. Loese jede deiner Aufgaben selbst und schreibe die Schluessel erst nach der Selbstpruefung.
9. In den Loesungen muss der Buchstabe und der exakte Text der richtigen Option stehen.
10. Keine abgeschnittenen Saetze. Keine Erklaerungen. Kein JSON. Kein Markdown.

Ausgabeformat, exakt so:
AUFGABEN
1. Anweisung: Waehle die richtige Option.
Satz: ...
A) ...
B) ...
C) ...
D) ...

2. Anweisung: Ist der Satz richtig?
Satz: ...
A) Ja
B) Nein

LOESUNGEN
1: A = exakter Text der Option A
2: B = Nein

Schreibe jetzt den vollstaendigen Block mit ${questionsCount} Aufgaben und danach den Loesungen.`;
}

function buildAudioPrompt({ level, lexicalTopic, questionsCount, exclude }) {
  const excludePart = exclude && exclude.length
    ? `\nDo not reuse these German sentences: ${exclude.slice(-12).map((item) => `"${item}"`).join(', ')}\n`
    : '';

  return `You are an experienced DaF teacher building listening-comprehension tasks with strong, fair distractors.

Create exactly ${questionsCount} short German listening tasks with one exact Russian translation and three wrong Russian options.
Level: ${level}. Do not use grammar or vocabulary above ${level}.
Lexical topic: ${lexicalTopic || 'Alltag'}.
${excludePart}
Rules:
1. Every German sentence is natural, complete, and 6 to 14 words long.
2. The correct Russian option is an exact translation.
3. Wrong options are realistic learner traps: similar word field, separable prefix, modal verb, preposition, case relation, movement direction, false friend, or verb valency.
4. All four options are Russian, similarly short, plausible, and distinct.

Output only a JSON array, no Markdown:
[
  {
    "audioText": "Ich hole das Rezept in der Apotheke ab.",
    "options": [
      "Я забираю рецепт в аптеке.",
      "Я отдаю рецепт в аптеке.",
      "Я забираю чек в аптеке.",
      "Я забираю рецепт у врача."
    ],
    "correct": 0
  }
]

Write exactly ${questionsCount} objects now.`;
}

// Запрос к модели. Следующая модель из списка пробуется, только если эта отказала сразу
// (HTTP-ошибка: модели нет, сервис недоступен) — такой отказ не тарифицируется. Если модель
// приняла запрос, AI Tunnel берёт деньги за всё, что она сгенерировала, даже когда мы не дождались
// ответа. Поэтому на таймауте, обрыве и пустом ответе перебор останавливается: следующая модель
// стоила бы ещё столько же (раньше за один запрос уходило до пяти платных вызовов подряд).
async function requestAiText(prompt, maxTokens, systemPrompt = '') {
  const key = aiKey();
  if (!key) {
    const error = new Error('AI API key is not configured. Set AITUNNEL_API_KEY, AI_TUNNEL_API_KEY, OPENAI_API_KEY, or AI_API_KEY.');
    error.statusCode = 503;
    throw error;
  }

  const fail = (statusCode, message) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
  };

  const pausedFor = aiGuard.pausedUntil - Date.now();
  if (pausedFor > 0) {
    throw fail(503, `AI paused after repeated failures, retry in ${Math.ceil(pausedFor / 60_000)} min`);
  }

  const errors = [];
  for (const model of AITUNNEL_MODELS) {
    // Рассуждающие модели не принимают max_tokens и просят max_completion_tokens; старые (gpt-4o)
    // не знают reasoning_effort. На такой отказ (400, бесплатный) та же модель повторяется.
    let tokenField = 'max_tokens';
    let effort = AI_REASONING_EFFORT;
    for (;;) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
      let response;
      let bodyText;
      try {
        response = await fetch(`${aiBaseUrl()}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            [tokenField]: maxTokens,
            ...(effort ? { reasoning_effort: effort } : {}),
            messages: [
              ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
              { role: 'user', content: prompt },
            ],
          }),
          signal: controller.signal,
        });
        bodyText = await response.text();
      } catch (error) {
        const reason = error?.name === 'AbortError'
          ? `no answer within ${Math.round(AI_TIMEOUT_MS / 1000)} s`
          : error?.message || String(error);
        console.warn(`[ai] ${model}: ${reason} — stop, the call is already billed`);
        notePaidFailure(`${model}: ${reason}`);
        throw fail(504, `AI generation stopped at ${model}: ${reason}`);
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        if (response.status === 400 && tokenField === 'max_tokens' && /max_completion_tokens/.test(bodyText)) {
          tokenField = 'max_completion_tokens';
          continue;
        }
        if (response.status === 400 && effort && /reasoning/i.test(bodyText)) {
          effort = null;
          continue;
        }
        errors.push(`${model}: HTTP ${response.status} ${bodyText.slice(0, 220)}`);
        break;
      }

      let data;
      try {
        data = JSON.parse(bodyText);
      } catch (_) {
        notePaidFailure(`${model}: answer is not JSON`);
        throw fail(502, `AI generation stopped at ${model}: answer is not JSON`);
      }
      const choice = data.choices?.[0];
      const content = choice?.message?.content;
      if (content && content.trim()) return content.trim();
      notePaidFailure(`${model}: empty response`);
      throw fail(502, `AI generation stopped at ${model}: empty response (finish_reason: ${choice?.finish_reason || '?'})`);
    }
  }

  throw fail(502, `AI generation failed, every model refused: ${errors.join(' | ')}`);
}

function putTtsCache(key, entry) {
  if (ttsAudioCache.has(key)) ttsAudioCache.delete(key);
  ttsAudioCache.set(key, entry);
  while (ttsAudioCache.size > TTS_CACHE_LIMIT) {
    const oldestKey = ttsAudioCache.keys().next().value;
    ttsAudioCache.delete(oldestKey);
  }
}

function ttsDiskPath(cacheKey) {
  const hash = crypto.createHash('sha256').update(cacheKey).digest('hex');
  return path.join(TTS_DISK_CACHE_DIR, `${hash}.mp3`);
}

function readTtsDiskCache(cacheKey) {
  try {
    const filePath = ttsDiskPath(cacheKey);
    if (!fs.existsSync(filePath)) return null;
    const buffer = fs.readFileSync(filePath);
    if (!buffer.length) return null;
    const entry = { buffer, contentType: 'audio/mpeg' };
    putTtsCache(cacheKey, entry);
    return entry;
  } catch (error) {
    console.warn('TTS disk cache read failed:', error?.message || error);
    return null;
  }
}

function writeTtsDiskCache(cacheKey, buffer) {
  try {
    fs.mkdirSync(TTS_DISK_CACHE_DIR, { recursive: true });
    fs.writeFileSync(ttsDiskPath(cacheKey), buffer);
  } catch (error) {
    console.warn('TTS disk cache write failed:', error?.message || error);
  }
}

function installQuizRoutes(app) {
  app.get('/healthz', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/quiz/status', (_req, res) => {
    res.json({
      ok: true,
      generationConfigured: Boolean(aiKey()),
      ttsConfigured: Boolean(ELEVENLABS_API_KEY),
      aiProvider: aiProvider(),
      aiBaseUrl: aiBaseUrl(),
      models: AITUNNEL_MODELS,
      ttsProvider: ELEVENLABS_API_KEY ? 'elevenlabs' : 'browser-fallback',
      ttsVoiceId: ELEVENLABS_VOICE_ID,
      ttsModelId: ELEVENLABS_MODEL_ID,
      ttsDiskCache: TTS_DISK_CACHE_DIR,
    });
  });

  app.post('/api/generate-questions', async (req, res) => {
    const { level, lexicalTopic, grammarTopic, isWortstellung, count, exclude } = req.body || {};
    if (!level || !grammarTopic) {
      return res.status(400).json({ error: 'level and grammarTopic are required' });
    }

    const questionsCount = Math.max(1, Math.min(20, Number(count) || 10));
    const cacheKey = `${level}:${grammarTopic}:${lexicalTopic || ''}:${isWortstellung ? 'w' : 'g'}`;
    if (questionPool[cacheKey] && questionPool[cacheKey].length >= questionsCount) {
      return res.json({ questions: questionPool[cacheKey].splice(0, questionsCount) });
    }

    const prompt = buildSyntheticPrompt({
      level,
      lexicalTopic,
      grammarTopic,
      isWortstellung,
      questionsCount,
      exclude: Array.isArray(exclude) ? exclude : [],
      topicRule: topicRuleFor(grammarTopic),
    });

    try {
      const text = await requestAiText(prompt, 8192, taskTypeSystemPrompt(grammarTopic, isWortstellung));
      const valid = parseSyntheticQuestions(text, questionsCount);
      if (!valid.length) {
        console.warn(`[quiz] ${grammarTopic} ${level}: unreadable AI answer: ${answerSnippet(text, 600)}`);
        notePaidFailure('unreadable answer');
        return res.status(502).json({ error: 'No valid synthetic questions in LLM response', detail: answerSnippet(text) });
      }

      if (valid.length > questionsCount) {
        if (!questionPool[cacheKey]) questionPool[cacheKey] = [];
        questionPool[cacheKey].push(...valid.slice(questionsCount));
      }

      notePaidSuccess();
      res.json({ questions: valid.slice(0, questionsCount) });
    } catch (error) {
      res.status(error.statusCode || 502).json({ error: error.message || 'Failed to generate questions' });
    }
  });

  app.post('/api/generate-audio-questions', async (req, res) => {
    const { level, lexicalTopic, count, exclude } = req.body || {};
    if (!level) return res.status(400).json({ error: 'level is required' });

    const questionsCount = Math.max(1, Math.min(20, Number(count) || 10));
    const cacheKey = `audio:${level}:${lexicalTopic || ''}`;
    if (audioQuestionPool[cacheKey] && audioQuestionPool[cacheKey].length >= questionsCount) {
      return res.json({ questions: audioQuestionPool[cacheKey].splice(0, questionsCount) });
    }

    const prompt = buildAudioPrompt({
      level,
      lexicalTopic,
      questionsCount: Math.max(questionsCount, 10),
      exclude: Array.isArray(exclude) ? exclude : [],
    });

    try {
      const text = await requestAiText(prompt, 4096);
      let valid = [];
      try {
        valid = parseJsonAudioQuestions(text, Math.max(questionsCount, 10), level, lexicalTopic);
      } catch (_) {
        valid = [];
      }

      if (!valid.length) {
        const pairs = parseAudioPairs(text, Math.max(questionsCount, 10));
        valid = pairs.map((pair) => formatAudioQuestion(pair, pairs, level, lexicalTopic)).filter(isValidQuestion);
      }
      if (!valid.length) {
        notePaidFailure('unreadable audio answer');
        return res.status(502).json({ error: 'No valid audio questions in LLM response', detail: answerSnippet(text) });
      }

      if (valid.length > questionsCount) {
        if (!audioQuestionPool[cacheKey]) audioQuestionPool[cacheKey] = [];
        audioQuestionPool[cacheKey].push(...valid.slice(questionsCount));
      }

      notePaidSuccess();
      res.json({ questions: valid.slice(0, questionsCount) });
    } catch (error) {
      res.status(error.statusCode || 502).json({ error: error.message || 'Failed to generate audio questions' });
    }
  });

  app.post('/api/tts', async (req, res) => {
    const text = String(req.body?.text || '').replace(/\s+/g, ' ').trim();
    if (!text) return res.status(400).json({ error: 'text is required' });
    if (text.length > 420) return res.status(400).json({ error: 'text is too long' });
    if (!ELEVENLABS_API_KEY) {
      return res.status(503).json({ error: 'ELEVENLABS_API_KEY is not configured' });
    }

    const cacheKey = `${ELEVENLABS_VOICE_ID}:${ELEVENLABS_MODEL_ID}:${text}`;
    const cached = ttsAudioCache.get(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-TTS-Cache', 'HIT');
      return res.send(cached.buffer);
    }
    const diskCached = readTtsDiskCache(cacheKey);
    if (diskCached) {
      res.setHeader('Content-Type', diskCached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-TTS-Cache', 'DISK');
      return res.send(diskCached.buffer);
    }

    try {
      const ttsResponse = await fetchWithTimeout(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(ELEVENLABS_VOICE_ID)}`, {
        method: 'POST',
        headers: {
          Accept: 'audio/mpeg',
          'Content-Type': 'application/json',
          'xi-api-key': ELEVENLABS_API_KEY,
        },
        body: JSON.stringify({
          text,
          model_id: ELEVENLABS_MODEL_ID,
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.75,
            use_speaker_boost: true,
          },
        }),
      }, TTS_TIMEOUT_MS);

      if (!ttsResponse.ok) {
        const detail = await ttsResponse.text().catch(() => '');
        return res.status(502).json({ error: 'ElevenLabs TTS failed', detail: detail.slice(0, 500) });
      }

      const contentType = ttsResponse.headers.get('content-type') || 'audio/mpeg';
      const buffer = Buffer.from(await ttsResponse.arrayBuffer());
      if (!buffer.length) return res.status(502).json({ error: 'ElevenLabs returned empty audio' });

      putTtsCache(cacheKey, { buffer, contentType });
      writeTtsDiskCache(cacheKey, buffer);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-TTS-Cache', 'MISS');
      res.send(buffer);
    } catch (error) {
      res.status(502).json({
        error: 'ElevenLabs TTS request failed',
        detail: error?.name === 'AbortError' ? `timeout after ${TTS_TIMEOUT_MS}ms` : error?.message || String(error),
      });
    }
  });
}

module.exports = { installQuizRoutes };
