/**
 * Wortschatz für die Stimmung von Schlagzeilen, getrennt nach Sprache, weil etwa "war" und "Fall"
 * je nach Sprache anderes bedeuten. Ein Stern am Ende steht für einen Wortanfang.
 */

export type Language = "de" | "en";

/**
 * auf / ab:   Richtungswörter. Ihre Wirkung hängt davon ab, worauf sie sich beziehen.
 * gut / schlecht: wirken immer gleich.
 * sanft:      schöne Hauptwörter wie Gewinn oder Rekord. Sie zählen nur, wenn nichts Schlechtes daneben steht.
 * last:       weniger davon ist besser (Verlust, Inflation, Kosten). Ohne Richtungswort zählt das Gewicht als schlecht.
 * offen:      Richtung sagt nichts über Firmen aus (Preise, Ausgaben).
 */
export type Kind = "auf" | "ab" | "gut" | "schlecht" | "sanft" | "last" | "offen";

type Words = Readonly<Partial<Record<Kind, Readonly<Record<number, string>>>>>;

export const WORDS: Readonly<Record<Language, Words>> = {
  de: {
    auf: {
      3: `explodier* verdoppel* verdreifach* vervielfach* hochschieß*`,
      2: `steig* stieg* gestiegen* gesteigert* kletter* geklettert wächst wachsen wuchs wuchsen gewachsen zulegen
          zulegte zugelegt springt springen sprang sprangen erhöh* hebt heben hob angehoben anheben hochgestuft
          hochgesetzt hochstufung* aufgestockt aufstocken erholt erholen erholung* angezogen anziehen anstieg*
          zuwachs ausgeweitet ausweiten rally* rallye* sprung zunehmen zugenommen plus`,
      1: `höher höhere höheren höherer größer`,
    },
    ab: {
      3: `stürzt stürzen stürzte stürzten abstürz* abgestürzt absturz* einbrech* eingebrochen einbruch* einbrüche*
          crash* gecrasht kollabier* kollaps*`,
      2: `fällt fallen fallende* fiel fielen gefallen sinkt sinken sinkende* sank sanken gesunken rutsch* abgerutscht
          abrutsch* schrumpf* geschrumpft verlier* verlor* senkt senken senkte gesenkt senkung* kürzt kürzen kürzte
          gekürzt kürzung* streicht streichen strich gestrichen streichung* halbier* reduzier* verringer*
          nachgegeben nachgeben rückgang* rückgänge* rückläufig* knickt eingeknickt einknick* sackt abgesackt
          schmilzt geschmolzen kappt gekappt herabgesetzt herabgestuft heruntergestuft herunterstuf* abgestuft
          abstufung* herabstufung* bröckel* talfahrt sinkflug minus einbußen verfall abbau`,
      1: `niedriger niedrigere* kleiner kleinere* geringer geringere* stagnier* schwind*`,
    },
    gut: {
      3: `übertrifft übertreffen übertraf übertroffen durchbruch* höhenflug* rekordgewinn* kursfeuerwerk*`,
      2: `optimis* aufwärts* aufschwung* boom* übergewichten overweight outperform* kaufempfehlung* stark starke
          starken starker starkes stärker stärkere* erfolg* bullish euphor* überzeugt überzeugen überzeugend* glänzt
          beflügel* profitier* erleichter* großauftrag* freispruch* freigabe* rekordhoch* zulassung*
          auftragsrekord* umsatzrekord* absatzrekord* gewinnrekord*
          zugelassen genehmigt genehmigung*`,
      1: `gewinnt gewinnen gewann positiv* knackt besser* zuversicht* einigung* auftrag aufträge* partnerschaft* kooperation* stabil* fester
          freundlich* entspann* zufrieden* rückkauf* rückkäufe*`,
    },
    schlecht: {
      3: `insolven* pleite* konkurs* betrug* betrüg* gewinnwarnung* katastroph* zusammenbruch*`,
      2: `schwach* schwäch* krise* warnt warnen warnte warnung* underweight untergewichten underperform*
          verkaufsempfehlung* rezession* stellenabbau entlass* entlässt klage klagen verklag* ermittl* ermittelt ermitteln drückt drücken gedrückt skandal*
          rückruf* eskal* streik* bearish enttäusch* strafe strafen strafzahlung* bußgeld* geldbuße* razzia* panik*
          flop* debakel* desaster* scheiter* gescheitert patzt verurteilt verfehlt verfehlen verfehlte kurzarbeit* leidet leiden litt schock* flaute*
          gewinnmitnahme* stopp stoppt gestoppt`,
      1: `negativ* belast* druck unsicher* verzöger* verschieb* verschoben problem* schwierig* bremst bremsen
          gebremst dämpf* teurer schließung* schwank* gegenwind kritik* vorwürfe* mangel*`,
    },
    sanft: {
      2: `rekord* gewinn gewinne gewinns gewinnen`,
      1: `wachstum* überschuss*`,
    },
    last: {
      3: `insolvenzen firmenpleiten`,
      2: `verlust* fehlbetrag* sorge sorgen angst ängste* zoll zölle* strafzoll* strafzölle*`,
      1: `risiko risiken defizit* spannungen`,
      0: `inflation* teuerung* arbeitslos* schulden* kosten* zins* leitzins* steuer steuern steuerlast ölpreis*
          gaspreis* strompreis* spritpreis* energiepreis* verbraucherpreis* rohstoffpreis* anleiherendite*`,
    },
    offen: { 0: `preis preise preisen goldpreis* goldpreise* temperatur* ausgaben` },
  },
  en: {
    auf: {
      3: `soar* surge surges surged surging skyrocket* rally rallies rallied doubles doubled doubling triples tripled`,
      2: `jump* gain gains gained gaining rise rises rose risen rising climb* pop pops popped spike spikes spiked
          advance advances advanced rebound* recover recovers recovered recovery raise raises raised raising lift lifts
          lifted boost* increas* grow grows grew growing hike hikes hiked widen* mount mounts mounted mounting expand*
          expansion accelerat*`,
      1: `higher wider bigger`,
    },
    ab: {
      3: `plunge* plunging plummet* crater* nosediv* crash* collaps* tank tanks tanked tanking tumbl*`,
      2: `fall falls fell falling fallen drop* declin* slump* sink sinks sank sinking sunk slid slide slides sliding slip
          slips slipped slipping dip dips dipped retreat* shed sheds lose loses losing lost cut cuts cutting slash* trim
          trims trimmed lowers lowered lowering reduc* shrink* shrank weaken* slow slows slowed slowing slowdown*
          suspend* scrap scraps scrapped halve* decreas* pare pares pared`,
      1: `lower smaller narrow* ease eases eased easing cool cools cooled cooling fade fades faded
          fading abate* subside*`,
    },
    gut: {
      3: `blowout breakthrough* outperform*`,
      2: `beat beats upgrad* strong* bullish exceed* tops topped win wins won winning success* succeed* optimis* upbeat approv*
          smash* crushes crushed`,
      1: `positive partnership* improv* better deal deals confident stable buyback* repurchas* settlement*`,
    },
    schlecht: {
      3: `bankrupt* fraud* default defaults defaulted delist*`,
      2: `miss misses missed missing weak weaker weakest weakness warn* downgrad* lawsuit* sue sues sued suing probe*
          investigat* recall recalls recalled layoff* bearish selloff* crisis war hack hacked breach* strike strikes
          penalt* disappoint* scandal* antitrust underperform* sanction* ban bans banned halt halts halted shutdown*
          hurt hurts hurting worsen* writedown* curb curbs nightmare toxic`,
      1: `negative pressure* uncertain* delay* struggl* problem* trouble* volatil* headwind* cautio* weigh weighs resign*`,
    },
    sanft: { 2: `record records`, 1: `profit* growth` },
    last: {
      2: `loss losses tariff* fear fears worry worries recession*`,
      1: `risk risks concern concerns tension* deficit* unemployment jobless`,
      0: `inflation* debt debts cost costs expense* yield yields rate rates tax taxes`,
    },
    offen: { 0: `price prices spending temperature* capex` },
  },
};

/** Endungen deutscher Zusammensetzungen: "Dividendenkürzung", "Rekordstrafe", "Umsatzsprung". */
export const SUFFIXES: readonly (readonly [RegExp, Kind, number])[] = [
  [/(einbruch|einbrüche|verfall|sturz|stürze|rutsch|kollaps|absturz)s?$/u, "ab", 3],
  [/(rückgang|rückgänge|kürzung|kürzungen|senkung|senkungen|streichung|streichungen|schwund|minus|abbau|knick|delle|schmelze|einbußen|halbierung)s?$/u, "ab", 2],
  [/(warnung|warnungen|betrug|pleite|pleiten|skandal|skandale|debakel|desaster|tief|tiefs|tiefststand|insolvenz)s?$/u, "schlecht", 3],
  [/(strafe|strafen|klage|klagen|krise|krisen|flaute|verbot|verbote|mitnahme|mitnahmen|schwäche|streik|streiks|stopp|schließung|schließungen|streit|konflikt|problem|probleme|problemen|zoll|zölle|zöllen|rückruf|rückrufe|abschreibung|abschreibungen|schock|panne|pannen|ausfall|ausfälle|entlassung|entlassungen)$/u, "schlecht", 2],
  [/(verlust|verluste|verlusten|sorge|sorgen|angst|ängste|risiko|risiken)$/u, "last", 2],
  [/(sprung|sprünge|verdopplung|verdoppelung)$/u, "auf", 3],
  [/(anstieg|erhöhung|erhöhungen|steigerung|steigerungen|zuwachs|zuwächse|plus|erholung|anhebung|anhebungen|rally|rallye)s?$/u, "auf", 2],
  [/(hoch|hochs|höchststand|rekordgewinn|rekordgewinne)$/u, "gut", 3],
  [/(kursgewinn|kursgewinne|auftrag|aufträge|durchbruch|zulassung|erfolg|erfolge|rückkauf|rückkäufe)n?$/u, "gut", 2],
  [/(gewinn|gewinne|gewinnen|wachstum|wachstums)$/u, "sanft", 1],
  [/(preis|preise|preisen)$/u, "offen", 0],
];

/** Wörter, die nur zufällig so enden. */
export const NOT_COMPOUND = /^(ur|vor)sprung|^(wolken|regierungs)|^vertief$|^verlust/u;

/** "ein", "nach", "an" und "zu" zählen nur am Satzende als Teil des Verbs. */
const END = "(?=\\s*(?:$|[,.:;!?|–—-]|\\d|um\\b|und\\b|nach\\b|wegen\\b|trotz\\b|weil\\b))";
const de = (source: string): RegExp => new RegExp(source.replaceAll("END", END), "giu");
const NOW = "(?:erwartet|geplant|gedacht|erhofft|befürchtet|prognostiziert|vorhergesagt|vermutet)";

/** Wendungen ohne Aussage über die Firma. Sie werden vorab entfernt. */
export const NEUTRAL_PHRASES: Readonly<Record<Language, readonly RegExp[]>> = {
  de: [
    /\bfällt\b(?=.{0,30}\b(?:geringer|kleiner|niedriger)\b.{0,5}\baus\b)/giu,
    /\bvom (allzeit|rekord|jahres|mehrjahres)(hoch|tief)\b|\b(kaum|un)[ ]?verändert\w*/giu,
    /gewichtsverlust\w*|abnehm(spritze|pille|mittel)\w*|stop-?loss\w*|disney[ -]?plus|krisenfest\w*/giu,
    /\bstarke[rnms]? (euro|dollar|franken|yen)\b/giu,
  ],
  en: [
    /\bfrom (a |an |its |their |the )?(all[- ]time|record|new|multi-?year|\d+[- ](week|month|year|day)) (high|low)s?\b/giu,
    /\bweight[- ]loss\b|\bhearing loss\b|\bstop[- ]loss(es)?\b|\brecord date\b|\bwar chest\b|\b(this|last|next) fall\b/giu,
    /\b(is|are|still) (a |still a )?strong buys?\b|\brisk[- ]free\b|\bdisney plus\b|\bcost of living\b/giu,
  ],
};

/** Wendungen mit fester Wirkung. Die Wirkung steht als Marke im Text und wird wie ein Wort behandelt. */
export const PHRASES: Readonly<Record<Language, readonly (readonly [RegExp, Kind, number])[]>> = {
  de: [
    // "Kein Ende der Krise": Das "kein" hebt die Krise nicht auf, sondern verlängert sie.
    [de("\\bkein ende (?:de[rs]|vo[nm]|in sicht)\\b"), "schlecht", 2],
    [de("(?:macht|machen|holt).{0,30}verluste? (?:wett|auf)"), "gut", 2],
    [de("\\bstürz(?:t|en|te|ten)\\b.{0,40}?\\bab\\b"), "ab", 3],
    [de("\\bbr(?:icht|echen|ach|achen)\\b.{0,50}?\\beinEND"), "ab", 3],
    [de("\\bknick(?:t|en|te|ten)\\b.{0,40}?\\beinEND"), "ab", 2],
    [de("\\b(?:gibt|geben|gab|gaben)\\b.{0,40}?\\bnachEND"), "ab", 2],
    [de("\\b(?:geht|gehen|ging|gingen)\\b.{0,40}?\\bzurück\\b"), "ab", 2],
    [de("\\b(?:rauscht|rutscht|fällt|sackt|stürzt|geht|schickt|zieht)\\b.{0,40}?\\b(?:in den keller|in die tiefe|nach unten|auf talfahrt)\\b"), "ab", 3],
    [de("\\b(?:im|in den) (?:sinkflug|sturzflug|freien fall|abwärtssog)\\b|\\bauf talfahrt\\b"), "ab", 3],
    [de("\\b(?:schießt|schießen|schnellt|springt|geht|treibt|zieht)\\b.{0,40}?\\b(?:hoch|in die höhe|nach oben|durch die decke)\\b"), "auf", 3],
    [de("\\b(?:zieht|ziehen|zog|zogen)\\b.{0,40}?\\banEND"), "auf", 2],
    [de("\\b(?:legt|legen|legte|legten)\\b.{0,40}?\\bzuEND"), "auf", 2],
    [de("\\b(?:im|ins|tief im) minus\\b"), "ab", 2],
    [de("\\b(?:im|ins) plus\\b"), "auf", 2],
    [de(`\\bmehr\\b(?: [\\p{L}]+)? als ${NOW}`), "auf", 2],
    [de(`(?:\\bhöher|\\bgrößer|\\bstärker) als ${NOW}`), "auf", 2],
    [de(`\\b(?:weniger|kleiner|geringer|niedriger)\\b(?: [\\p{L}]+){0,3} als ${NOW}`), "ab", 2],
    [de(`\\bbesser als ${NOW}`), "gut", 2],
    [de(`\\bschlechter als ${NOW}`), "schlecht", 2],
    [de("(?<!\\p{L})über (?:den |der )?(?:\\p{L}+ )?(?:erwartungen|prognosen|schätzungen)\\b"), "gut", 3],
    [de("\\b(?:unter|hinter) (?:den |der )?(?:\\p{L}+ )?(?:erwartungen|prognosen|schätzungen)\\b"), "schlecht", 3],
    [de("\\bruf(?:t|en)\\b.{0,60}?\\bzurück\\b"), "schlecht", 2],
    [de("\\b(?:lässt|lassen|ließ|ließen)\\b.{0,30}?\\bnachEND"), "ab", 2],
    [de("\\bzieht\\b.{0,30}?\\b(?:prognose|ausblick|jahresziel)\\p{L}*\\b.{0,10}?\\bzurück\\b"), "schlecht", 2],
    [de("\\bverdien(?:t|te|en|ten)\\b(?: \\p{L}+)? mehr\\b"), "gut", 2],
    [de("\\bverdien(?:t|te|en|ten)\\b(?: \\p{L}+)? weniger\\b"), "schlecht", 2],
    [de("\\bbr(?:icht|echen|ach|achen)\\b.{0,30}?\\bweg\\b"), "ab", 3],
    [de("\\bschließ(?:t|en)\\b.{0,30}?\\b(?:werke?|filialen?|standorte?|fabriken?|läden)\\b"), "schlecht", 2],
    [de("\\b(?:wächst|wachsen|steigt|steigen|zulegen)\\b(?: \\p{L}+)? langsamer\\b"), "schlecht", 1],
    [de("\\bschafft\\b.{0,30}?\\b(?:stellen|jobs|arbeitsplätze)\\b"), "gut", 1],
    [de("\\bweniger (?:gewinn|umsatz|absatz)\\b"), "schlecht", 2],
    [de("\\bmehr (?:gewinn|umsatz|absatz)\\b"), "gut", 2],
    [de("\\bkämpf(?:t|en) (?:mit|gegen)\\b"), "schlecht", 1],
    [de("\\bstreicht\\b.{0,30}?\\beinEND"), "gut", 1],
    [de("\\b(?:streicht|streichen|baut|bauen|kürzt)\\b.{0,40}?\\b(?:stellen|jobs|arbeitsplätze|mitarbeiter)\\b(?: ab\\b)?"), "schlecht", 2],
    [de("\\b(?:stellen|jobs|arbeitsplätze)\\b.{0,20}?\\b(?:streichen|gestrichen|abbauen|abgebaut|weg)\\b"), "schlecht", 2],
    [de("\\beinigung\\b.{0,40}?(?:streit|konflikt)\\p{L}*|(?:streit|konflikt)\\p{L}*.{0,25}?\\bbeigelegt\\b"), "gut", 2],
    [de("\\bunter druck\\b|\\bauf dem prüfstand\\b"), "schlecht", 2],
    [de("\\brote zahlen\\b|\\bin den roten zahlen\\b"), "schlecht", 2],
    [de("\\bschwarze[n]? zahlen\\b"), "gut", 2],
  ],
  en: [
    [/\bno longer (?:a |an )?(?:strong )?(?:buy|outperform|overweight)\b/giu, "schlecht", 2],
    [/\b(strikes?|struck|signs?|signed|inks?|inked|lands?|landed|secures?|secured|wins?|won)\b(?: [\w$.&-]+){0,4}? (deal|partnership|agreement|contract|pact|order)s?\b/giu, "gut", 2],
    [/\b(all[- ]time|record|new|multi-?year|\d+[- ](week|month|year|day)) highs?\b/giu, "gut", 3],
    [/\b(all[- ]time|record|new|multi-?year|\d+[- ](week|month|year|day)) lows?\b/giu, "schlecht", 3],
    [/\b(lays?|laying|laid) off\b|\bjob cuts?\b|\b(cuts?|cutting|slash(es|ing)?|eliminat(es?|ing))\b.{0,25}?\b(jobs|staff|workforce|positions|workers)\b/giu, "schlecht", 2],
    [/\b(beats?|tops?|topped|exceeds?|crush(es|ed)?|smash(es|ed)?)\b.{0,30}?\b(estimates|expectations|forecasts?|views)\b/giu, "gut", 3],
    [/\b(miss(es|ed)?|lags?|trails?)\b.{0,30}?\b(estimates|expectations|forecasts?|views)\b/giu, "schlecht", 3],
    [/\b(closes?|closing|shuts?|shutters?|shuttering)\b.{0,30}?\b(stores|plants?|factory|factories|branches|restaurants|locations)\b/giu, "schlecht", 2],
    [/\bfail(s|ed|ures?)?\b(?! to\b)/giu, "schlecht", 2],
    [/\b(withdraws?|withdrew|pulls?|pulled|scraps?|suspends?)\b.{0,20}?\b(guidance|forecast|outlook)\b/giu, "schlecht", 2],
    [/\babove .{0,20}?\b(estimates|expectations|forecasts?|views)\b/giu, "gut", 2],
    [/\bbelow .{0,20}?\b(estimates|expectations|forecasts?|views)\b/giu, "schlecht", 2],
    [/\b(falls?|fell|comes?|came) short\b|\bunder (pressure|fire|scrutiny|investigation)\b/giu, "schlecht", 2],
    [/\b(profit|earnings|sales|revenue) warnings?\b/giu, "schlecht", 3],
    [/\bfined\b|\b(billion|million|record|hefty|\$[\d.]+[bmk]?n?) fines?\b|\bfaces? fines?\b/giu, "schlecht", 2],
    [/\b(erases?|erased|pares?|pared|trims?|trimmed|gives? up|gave up|wipes? out)\b.{0,15}? gains\b/giu, "schlecht", 1],
    [/\bsettle[sd]?\b.{0,40}?\b(lawsuits?|litigation|probe|claims|dispute|case)\b/giu, "gut", 1],
    [/\bsell[- ]?offs?\b|\bsells? off\b/giu, "schlecht", 2],
    [/\b(better|stronger)[- ]than[- ](expected|feared)\b/giu, "gut", 2],
    [/\b(worse|weaker)[- ]than[- ](expected|feared)\b/giu, "schlecht", 2],
    [/\b(less|smaller|narrower|lower)[- ]than[- ](expected|feared|forecast)\b/giu, "ab", 2],
    [/\b(more|higher|bigger|larger|wider)[- ]than[- ](expected|feared|forecast)\b/giu, "auf", 2],
    [/\brais(es?|ed|ing) (questions|doubts|eyebrows)\b/giu, "schlecht", 1],
    [/\bin the red\b/giu, "schlecht", 2],
  ],
};

/** "Starke Zahlen" sind gut, aber "fällt stark" und "starker Einbruch" sind nur eine Verstärkung. */
export const INTENSIFIER = /^(stark|starke[rnms]?|stärkere?|strong|stronger|strongly)$/u;

/** Womit sich ein Richtungswort sonst befasst. Steht es näher als eine Last, bleibt die Richtung, wie sie ist. */
export const TOPICS: Readonly<Record<Language, RegExp>> = {
  de: /(aktien?|kurse?n?|kurses|börsen?|dax|index|umsatz|umsatzes|umsätze|gewinne?n?|gewinns|prognosen?|ausblick|jahresziele?|nachfrage|absatz|margen?|geschäfte?|werte|dividenden?|wachstum|kursziele?|konjunktur|stimmung)$/u,
  en: /^(stocks?|shares?|profits?|earnings|revenues?|sales|outlook|guidance|forecasts?|demand|margins?|dow|nasdaq|futures|markets?|wall|goal|goals|dividends?|growth|orders|bookings|deliveries)$/u,
};

/** Gleichbedeutende Wortgruppen auf ein Wort bringen, damit "price" darin nicht als Preis zählt. */
export const REWRITES: Readonly<Record<Language, readonly (readonly [RegExp, string])[]>> = {
  de: [
    // "Angst vor einer Rezession schwindet": Es schwindet die Angst, nicht die Rezession.
    [/\b(sorgen?|angst|furcht)\b (?:vor|um) (?:(?:einer|einem|der|dem|den|die|neuen|neuer|höheren) )?\p{L}+/giu, "$1"],
  ],
  en: [
    [/\bprice targets?\b/giu, "goal"],
    [/\b(stock|share) prices?\b/giu, "stock"],
    [/\bfor the first time\b/giu, " "],
    [/\b(fears?|worries|concerns?|risks?)\b (?:of|about|over) (?:(?:a|an|the|new|higher) )?[\w-]+/giu, "$1"],
  ],
};

export const NEGATION_BEFORE: Readonly<Record<Language, RegExp>> = {
  de: /^(nicht|kein|keine|keinen|keiner|keinem|ohne|nie|niemals|weder|kaum|vermeidet|vermeiden|entgeht|verhindert|verhindern)$/u,
  en: /^(not|no|never|without|cannot|\w+n't|hardly|fails?|failed|avoid|avoids|avoided|avert|averts|averted|dodges?|dodged|escapes?|escaped)$/u,
};
/** Im Deutschen steht die Verneinung oft nach dem Verb: "Aktie steigt nicht". */
export const NEGATION_AFTER: Readonly<Record<Language, RegExp | null>> = {
  de: /^(nicht|kaum|abgewendet)$/u,
  en: null,
};

/** Hier beginnt ein neuer Gedanke, Richtungswort und Bezug liegen nie auf verschiedenen Seiten. */
export const BARRIERS: Readonly<Record<Language, RegExp>> = {
  de: /^(\||weil|während|nachdem|wegen|trotz|obwohl|aber|doch|und|nach|vor|aus|durch|mit|dank|angesichts|aufgrund|auf)$/u,
  en: /^(\||as|while|after|amid|despite|although|though|but|and|on|over|from|by|before|with|due|because|since|even)$/u,
};
/** Was danach kommt, ist nur eine Einschränkung und zählt weniger. */
export const CONCESSIVE: Readonly<Record<Language, RegExp>> = {
  de: /^(trotz|obwohl)$/u,
  en: /^(despite|although|though)$/u,
};
