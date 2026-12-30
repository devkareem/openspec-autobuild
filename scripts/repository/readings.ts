// How a text can be written. Links, HTML, JSON, code, Markdown, mails and the output of Git all write some
// signs in ways of their own. This takes them away, so that the rules in forms.ts know nothing about it.
import { domainToUnicode } from 'node:url';

/**
 * Every letter of a language that has a name in HTML, and the signs of a keyboard, each behind its name.
 * All come from the official list: https://html.spec.whatwg.org/entities.json
 */
const HTML = new Map(
  String.raw`
  AEligÆ AacuteÁ AbreveĂ AcircÂ AcyА AgraveÀ AlphaΑ AmacrĀ AogonĄ AringÅ AtildeÃ AumlÄ BcyБ BetaΒ
  CHcyЧ CacuteĆ CcaronČ CcedilÇ CcircĈ CdotĊ ChiΧ DJcyЂ DScyЅ DZcyЏ DcaronĎ DcyД DeltaΔ DstrokĐ
  ENGŊ ETHÐ EacuteÉ EcaronĚ EcircÊ EcyЭ EdotĖ EgraveÈ EmacrĒ EogonĘ EpsilonΕ EtaΗ EumlË FcyФ GJcyЃ
  GammadϜ GammaΓ GbreveĞ GcedilĢ GcircĜ GcyГ GdotĠ HARDcyЪ HcircĤ HstrokĦ IEcyЕ IJligĲ IOcyЁ
  IacuteÍ IcircÎ IcyИ Idotİ IgraveÌ ImacrĪ IogonĮ IotaΙ ItildeĨ IukcyІ IumlÏ JcircĴ JcyЙ JsercyЈ
  JukcyЄ KHcyХ KJcyЌ KappaΚ KcedilĶ KcyК LJcyЉ LacuteĹ LambdaΛ LcaronĽ LcedilĻ LcyЛ LmidotĿ
  LstrokŁ McyМ MuΜ NJcyЊ NacuteŃ NcaronŇ NcedilŅ NcyН NtildeÑ NuΝ OEligŒ OacuteÓ OcircÔ OcyО
  OdblacŐ OgraveÒ OmacrŌ OmegaΩ OmicronΟ OslashØ OtildeÕ OumlÖ PcyП PhiΦ PiΠ PsiΨ RacuteŔ RcaronŘ
  RcedilŖ RcyР RhoΡ SHCHcyЩ SHcyШ SOFTcyЬ SacuteŚ ScaronŠ ScedilŞ ScircŜ ScyС SigmaΣ THORNÞ TSHcyЋ
  TScyЦ TauΤ TcaronŤ TcedilŢ TcyТ ThetaΘ TstrokŦ UacuteÚ UbrcyЎ UbreveŬ UcircÛ UcyУ UdblacŰ
  UgraveÙ UmacrŪ UogonŲ UpsilonΥ Upsiϒ UringŮ UtildeŨ UumlÜ VcyВ WcircŴ XiΞ YAcyЯ YIcyЇ YUcyЮ
  YacuteÝ YcircŶ YcyЫ YumlŸ ZHcyЖ ZacuteŹ ZcaronŽ ZcyЗ ZdotŻ ZetaΖ aacuteá abreveă acircâ acyа
  aeligæ agraveà alphaα amacrā angstÅ aogoną aringå atildeã aumlä bcyб betaβ cacuteć ccaronč
  ccedilç ccircĉ cdotċ chcyч chiχ dcaronď dcyд deltaδ digammaϝ djcyђ dscyѕ dstrokđ dzcyџ eacuteé
  ecaroně ecircê ecyэ edotė egraveè emacrē engŋ eogonę epsilonε epsivϵ epsiε etaη ethð eumlë fcyф
  fnofƒ gacuteǵ gammadϝ gammaγ gbreveğ gcircĝ gcyг gdotġ gjcyѓ hardcyъ hcircĥ hstrokħ
  iacuteí icircî icyи iecyе igraveì ijligĳ imacrī imathı impedƵ inodotı iocyё iogonį iotaι itildeĩ
  iukcyі iumlï jcircĵ jcyй jmathȷ jsercyј jukcyє kappavϰ kappaκ kcedilķ kcyк kgreenĸ khcyх kjcyќ
  lacuteĺ lambdaλ lcaronľ lcedilļ lcyл ljcyљ lmidotŀ lstrokł mcyм muμ nacuteń naposŉ ncaronň
  ncedilņ ncyн njcyњ ntildeñ nuν oacuteó ocircô ocyо odblacő oeligœ ograveò ohmΩ omacrō omegaω
  omicronο ordfª ordmº oslashø otildeõ oumlö pcyп phivϕ phiφ pivϖ piπ psiψ racuteŕ rcaronř rcedilŗ
  rcyр rhovϱ rhoρ sacuteś scaronš scedilş scircŝ scyс shchcyщ shcyш sigmafς sigmavς sigmaσ softcyь
  straightepsilonϵ straightphiϕ szligß tauτ tcaronť tcedilţ tcyт thetasymϑ thetavϑ thetaθ thornþ
  tscyц tshcyћ tstrokŧ uacuteú ubrcyў ubreveŭ ucircû ucyу udblacű ugraveù umacrū uogonų upsihϒ
  upsilonυ upsiυ uringů utildeũ uumlü varepsilonϵ varkappaϰ varphiϕ varpiϖ varrhoϱ varsigmaς
  varthetaϑ vcyв wcircŵ xiξ yacuteý yacyя ycircŷ ycyы yicyї yucyю yumlÿ zacuteź zcaronž zcyз zdotż
  zetaζ zhcyж
  AMP& amp& QUOT" quot" LT< lt< GT> gt> apos' commat@ period. sol/ bsol\ colon: semi; comma, lowbar_
  UnderBar_ hyphen- dash- num# excl! quest? dollar$ percnt% plus+ equals= ast* midast* Hat^ lpar( rpar)
  lsqb[ lbrack[ rsqb] rbrack] lcub{ lbrace{ rcub} rbrace} verbar| vert| VerticalLine|
  `
    .trim()
    .split(/\s+/)
    .map((one) => [one.replace(/[^A-Za-z]+$/, ''), one.replace(/^[A-Za-z]+/, '')] as const),
);
/** Nobody sees these, also in the middle of a word. */
const UNSEEN = /^(?:shy|zwn?j|[lr]rm|ZeroWidthSpace|NoBreak)$/;

/** Letters with accents, letters of double width, and the colors of a terminal, all written in one way. */
export const plain = (text: string) =>
  text
    .normalize('NFKC')
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b?\[[\d;]*\dm/g, '')
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '');

/** The sign with this number. A line break or another code becomes a space, so that the lines stay. */
const sign = (code: number) => (code > 0x1f && code < 0x110000 ? String.fromCodePoint(code) : ' ');

/** The letters that these bytes mean. When they are not UTF-8, each byte is one letter. */
function letters(bytes: Buffer): string {
  const text = bytes.toString('utf8');
  return Array.from(text.includes('\ufffd') ? bytes.toString('latin1') : text, (one) =>
    sign(one.codePointAt(0) ?? 0),
  ).join('');
}

/** The same for a text such as %C3%BC, =C3=BC or \xc3\xbc. */
const fromHex = (text: string) => letters(Buffer.from(text.replace(/[^\da-f]/gi, ''), 'hex'));

/** Takes away one layer of the ways in which programs write signs: HTML, code and JSON, links, Markdown. */
const unwrap = (text: string) =>
  text
    .replace(
      /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z][a-z\d]{1,31}));/gi,
      (_, decimal, hex, name) => {
        if (decimal) return sign(Number(decimal));
        if (hex) return sign(parseInt(String(hex), 16));
        // Every other name is a sign that is on no keyboard, such as a long dash.
        return HTML.get(String(name)) ?? (UNSEEN.test(String(name)) ? '' : ' ');
      },
    )
    .replace(/(?:\\{1,8}x[\da-f]{2})+/gi, fromHex)
    .replace(/(?:\\{1,8}[0-3][0-7]{2})+/g, (all) =>
      letters(Buffer.from([...all.matchAll(/\d{3}/g)].map(([octal]) => parseInt(octal, 8)))),
    )
    .replace(/\\{1,8}u(?:\{([\da-f]{1,6})\}|([\da-f]{4}))/gi, (_, long, short) =>
      sign(parseInt(String(long ?? short), 16)),
    )
    .replace(/(?:%[\da-f]{2})+/gi, fromHex)
    .replace(/\bxn--[a-z\d-]{1,59}/gi, (all) => domainToUnicode(all))
    .replace(/\\{1,8}([_*@+.&#~!()[\]{}"'`/-])/g, '$1');

const breaksOf = (text: string) => text.replace(/[^\n]/g, '');

const WORD = String.raw`=\?[\w-]{1,40}\?[bq]\?[^?\s]{0,200}\?=`;
const WORDS = new RegExp(String.raw`${WORD}(?:\s{1,9}${WORD})*`, 'gi');

/**
 * Mails, and the patches that Git writes like one: =?UTF-8?q?M=C3=BCller?= in the head, and M=C3=BCller below.
 * Long words and lines are broken there. They are put together, and their line breaks come behind them.
 */
function fromMail(text: string): string {
  const all = text
    .replace(
      WORDS,
      (words) =>
        [...words.matchAll(/\?([bq])\?([^?\s]*)\?=/gi)]
          .map(([, how = '', word = '']) =>
            /b/i.test(how)
              ? letters(Buffer.from(word, 'base64'))
              : word.replace(/(?:=[\da-f]{2})+/gi, fromHex),
          )
          .join('') + breaksOf(words),
    )
    // Only bytes that are a letter of UTF-8. Anything else can be the value of a setting.
    .replace(/(?:=(?:C[2-9A-F]|[DE][\dA-F]|F[0-4])(?:=[89AB][\dA-F]){1,3})+/g, fromHex);
  if (!/quoted-printable/i.test(text)) return all;
  return all
    .replace(
      /^(?:[^\n]*=\r?\n)+[^\n]*/gm,
      (lines) => lines.replace(/=\r?\n/g, '') + breaksOf(lines),
    )
    .replace(/(?:=[\dA-F]{2})+/g, fromHex);
}

/** HTML can have a tag in the middle of a name, such as for bold letters. */
const withoutTags = (text: string) => text.replace(/<\/?[a-z][^<>]{0,300}>/gi, breaksOf);

/**
 * The text as it is, and as a person would read it after all programs took their layers away. All are
 * searched, because a path such as C:\u0041 can look like a layer and is none.
 */
export function readings(text: string): string[] {
  const all = new Set<string>();
  for (const one of [text, fromMail(text)]) {
    let last = plain(one);
    all.add(last);
    for (let layer = 0; layer < 3; layer++) {
      const next = plain(unwrap(last));
      if (next === last) break;
      last = next;
    }
    all.add(last).add(withoutTags(last));
  }
  return [...all];
}
