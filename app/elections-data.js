/*
 * World elections data for News Center, shared by both apps' elections view (elections.js, which
 * reads through the host's fetch bridge) and GitHub's daily data job
 * (.github/scripts/elections-data.mjs, in Node).
 *
 * The dates come from English Wikipedia's yearly "national electoral calendar" pages, which
 * volunteers keep up to date; Wikipedia and Wikidata link each election to its place, its Hebrew
 * article and, once it's over, its winners; the news comes from Google News searches. Nothing
 * needs a key or an account, and the years are worked out from today, so nothing here needs a
 * yearly update. See docs/elections-data.md.
 *
 *   buildElections({ fetchText, now, full }) → { version, generated, mode, sources, entries }
 *     fetchText(url) → Promise<{ ok, status, text }>; full adds the winners (GitHub's job does).
 * The apps first read the copy GitHub's job publishes every day (DATA_URL) and build the list
 * themselves only when that copy is missing or old.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NewsCenterElectionsData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const VERSION = 1;
  const DATA_URL = 'https://raw.githubusercontent.com/EyalShimshi/news-center/data/elections.json';
  const EN_API = 'https://en.wikipedia.org/w/api.php';
  const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
  const COMMONS_FILE = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
  const COMMONS_THUMB = 'https://upload.wikimedia.org/wikipedia/commons/thumb/';
  const DAY_MS = 24 * 60 * 60 * 1000;
  // How far back the list goes, so the latest results stay in sight.
  const PAST_DAYS = 200;
  // The published copy counts as current for this long; after that the apps build their own.
  const FRESH_MS = 3 * DAY_MS;
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const MONTH_RE = MONTHS.join('|');

  // Countries and territories by Wikidata id: [ISO code, Hebrew name, English name, flag file on
  // Wikimedia Commons, the file's folder there (the first two letters of its name's MD5)]. Made
  // once from Wikidata (docs/elections-data.md tells how); a place that isn't here gets its names
  // from Wikidata and no flag.
  const COUNTRIES = {
    Q16: ['CA', 'קנדה', 'Canada', 'Flag of Canada (Pantone).svg', 'd9'],
    Q17: ['JP', 'יפן', 'Japan', 'Flag of Japan.svg', '9e'],
    Q20: ['NO', 'נורווגיה', 'Norway', 'Flag of Norway.svg', 'd9'],
    Q21: ['', 'אנגליה', 'England', 'Flag of England.svg', 'be'],
    Q22: ['', 'סקוטלנד', 'Scotland', 'Flag of Scotland.svg', '10'],
    Q25: ['', 'ויילס', 'Wales', 'Flag of Wales.svg', 'dc'],
    Q26: ['', 'צפון אירלנד', 'Northern Ireland', '', ''],
    Q27: ['IE', 'אירלנד', 'Ireland', 'Flag of Ireland.svg', '45'],
    Q28: ['HU', 'הונגריה', 'Hungary', 'Flag of Hungary.svg', 'c1'],
    Q29: ['ES', 'ספרד', 'Spain', 'Flag of Spain.svg', '9a'],
    Q30: ['US', 'ארצות הברית', 'United States', 'Flag of the United States (DDD-F-416E specifications).svg', '96'],
    Q31: ['BE', 'בלגיה', 'Belgium', 'Flag of Belgium.svg', '65'],
    Q32: ['LU', 'לוקסמבורג', 'Luxembourg', 'Flag of Luxembourg.svg', 'da'],
    Q33: ['FI', 'פינלנד', 'Finland', 'Flag of Finland.svg', 'bc'],
    Q34: ['SE', 'שוודיה', 'Sweden', 'Flag of Sweden.svg', '4c'],
    Q35: ['DK', 'דנמרק', 'Denmark', 'Flag of Denmark.svg', '9c'],
    Q36: ['PL', 'פולין', 'Poland', 'Flag of Poland.svg', '12'],
    Q37: ['LT', 'ליטא', 'Lithuania', 'Flag of Lithuania.svg', '11'],
    Q38: ['IT', 'איטליה', 'Italy', 'Flag of Italy.svg', '03'],
    Q39: ['CH', 'שווייץ', 'Switzerland', 'Flag of Switzerland.svg', 'f3'],
    Q40: ['AT', 'אוסטריה', 'Austria', 'Flag of Austria.svg', '41'],
    Q41: ['GR', 'יוון', 'Greece', 'Flag of Greece.svg', '5c'],
    Q43: ['TR', 'טורקיה', 'Turkey', 'Flag of Turkey.svg', 'b4'],
    Q45: ['PT', 'פורטוגל', 'Portugal', 'Flag of Portugal (official).svg', 'a8'],
    Q51: ['AQ', 'אנטארקטיקה', 'Antarctica', '', ''],
    Q55: ['NL', 'הולנד', 'Netherlands', 'Flag of the Netherlands.svg', '20'],
    Q77: ['UY', 'אורוגוואי', 'Uruguay', 'Flag of Uruguay.svg', 'fe'],
    Q79: ['EG', 'מצרים', 'Egypt', 'Flag of Egypt.svg', 'fe'],
    Q96: ['MX', 'מקסיקו', 'Mexico', 'Flag of Mexico.svg', 'fc'],
    Q114: ['KE', 'קניה', 'Kenya', 'Flag of Kenya.svg', '49'],
    Q115: ['ET', 'אתיופיה', 'Ethiopia', 'Flag of Ethiopia.svg', '71'],
    Q117: ['GH', 'גאנה', 'Ghana', 'Flag of Ghana.svg', '19'],
    Q142: ['FR', 'צרפת', 'France', 'Flag of France.svg', 'c3'],
    Q145: ['GB', 'בריטניה', 'United Kingdom', 'Flag of the United Kingdom (3-5).svg', '83'],
    Q148: ['CN', 'סין', 'People\'s Republic of China', 'Flag of the People\'s Republic of China.svg', 'fa'],
    Q155: ['BR', 'ברזיל', 'Brazil', 'Flag of Brazil.svg', '05'],
    Q159: ['RU', 'רוסיה', 'Russia', 'Flag of Russia.svg', 'f3'],
    Q183: ['DE', 'גרמניה', 'Germany', 'Flag of Germany.svg', 'ba'],
    Q184: ['BY', 'בלארוס', 'Belarus', 'Flag of Belarus.svg', '85'],
    Q189: ['IS', 'איסלנד', 'Iceland', 'Flag of Iceland.svg', 'ce'],
    Q191: ['EE', 'אסטוניה', 'Estonia', 'Flag of Estonia.svg', '8f'],
    Q211: ['LV', 'לטביה', 'Latvia', 'Flag of Latvia.svg', '84'],
    Q212: ['UA', 'אוקראינה', 'Ukraine', 'Flag of Ukraine.svg', '49'],
    Q213: ['CZ', 'צ\'כיה', 'Czech Republic', 'Flag of the Czech Republic.svg', 'cb'],
    Q214: ['SK', 'סלובקיה', 'Slovakia', 'Flag of Slovakia.svg', 'e6'],
    Q215: ['SI', 'סלובניה', 'Slovenia', 'Flag of Slovenia.svg', 'f0'],
    Q217: ['MD', 'מולדובה', 'Moldova', 'Flag of Moldova.svg', '27'],
    Q218: ['RO', 'רומניה', 'Romania', 'Flag of Romania.svg', '73'],
    Q219: ['BG', 'בולגריה', 'Bulgaria', 'Flag of Bulgaria.svg', '9a'],
    Q221: ['MK', 'מקדוניה הצפונית', 'North Macedonia', 'Flag of North Macedonia.svg', '79'],
    Q222: ['AL', 'אלבניה', 'Albania', 'Flag of Albania.svg', '36'],
    Q223: ['GL', 'גרינלנד', 'Greenland', 'Flag of Greenland.svg', '09'],
    Q224: ['HR', 'קרואטיה', 'Croatia', 'Flag of Croatia.svg', '1b'],
    Q225: ['BA', 'בוסניה והרצגובינה', 'Bosnia and Herzegovina', 'Flag of Bosnia and Herzegovina.svg', 'bf'],
    Q227: ['AZ', 'אזרבייג\'ן', 'Azerbaijan', 'Flag of Azerbaijan.svg', 'dd'],
    Q228: ['AD', 'אנדורה', 'Andorra', 'Flag of Andorra.svg', '19'],
    Q229: ['CY', 'קפריסין', 'Cyprus', 'Flag of Cyprus.svg', 'd4'],
    Q230: ['GE', 'גאורגיה', 'Georgia', 'Flag of Georgia.svg', '0f'],
    Q232: ['KZ', 'קזחסטן', 'Kazakhstan', 'Flag of Kazakhstan.svg', 'd3'],
    Q233: ['MT', 'מלטה', 'Malta', 'Flag of Malta.svg', '73'],
    Q235: ['MC', 'מונקו', 'Monaco', 'Flag of Monaco.svg', 'ea'],
    Q236: ['ME', 'מונטנגרו', 'Montenegro', 'Flag of Montenegro.svg', '64'],
    Q237: ['VA', 'קריית הוותיקן', 'Vatican City', 'Flag of Vatican City (2023–present).svg', 'b3'],
    Q238: ['SM', 'סן מרינו', 'San Marino', 'Flag of San Marino.svg', 'b1'],
    Q241: ['CU', 'קובה', 'Cuba', 'Flag of Cuba.svg', 'bd'],
    Q242: ['BZ', 'בליז', 'Belize', 'Flag of Belize.svg', 'e7'],
    Q244: ['BB', 'ברבדוס', 'Barbados', 'Flag of Barbados.svg', 'ef'],
    Q252: ['ID', 'אינדונזיה', 'Indonesia', 'Flag of Indonesia.svg', '9f'],
    Q258: ['ZA', 'דרום אפריקה', 'South Africa', 'Flag of South Africa.svg', 'af'],
    Q262: ['DZ', 'אלג\'יריה', 'Algeria', 'Flag of Algeria.svg', '77'],
    Q265: ['UZ', 'אוזבקיסטן', 'Uzbekistan', 'Flag of Uzbekistan.svg', '84'],
    Q298: ['CL', 'צ\'ילה', 'Chile', 'Flag of Chile.svg', '78'],
    Q334: ['SG', 'סינגפור', 'Singapore', 'Flag of Singapore.svg', '48'],
    Q347: ['LI', 'ליכטנשטיין', 'Liechtenstein', 'Flag of Liechtenstein.svg', '47'],
    Q398: ['BH', 'בחריין', 'Bahrain', 'Flag of Bahrain.svg', '2c'],
    Q399: ['AM', 'ארמניה', 'Armenia', 'Flag of Armenia.svg', '2f'],
    Q403: ['RS', 'סרביה', 'Serbia', 'Flag of Serbia.svg', 'ff'],
    Q408: ['AU', 'אוסטרליה', 'Australia', 'Flag of Australia (converted).svg', '88'],
    Q414: ['AR', 'ארגנטינה', 'Argentina', 'Flag of Argentina.svg', '1a'],
    Q419: ['PE', 'פרו', 'Peru', 'Flag of Peru.svg', 'cf'],
    Q423: ['KP', 'קוריאה הצפונית', 'North Korea', 'Flag of North Korea (Naenara Oct 2026).svg', 'fa'],
    Q424: ['KH', 'קמבודיה', 'Cambodia', 'Flag of Cambodia.svg', '83'],
    Q574: ['TP', 'מזרח טימור', 'Timor-Leste', 'Flag of East Timor.svg', '26'],
    Q657: ['TD', 'צ\'אד', 'Chad', 'Flag of Chad.svg', '4b'],
    Q664: ['NZ', 'ניו זילנד', 'New Zealand', 'Flag of New Zealand.svg', '3e'],
    Q668: ['IN', 'הודו', 'India', 'Flag of India.svg', '41'],
    Q672: ['TV', 'טובאלו', 'Tuvalu', 'Flag of Tuvalu.svg', '38'],
    Q678: ['TO', 'טונגה', 'Tonga', 'Flag of Tonga.svg', '9a'],
    Q683: ['WS', 'סמואה', 'Samoa', 'Flag of Samoa.svg', '31'],
    Q685: ['SB', 'איי שלמה', 'Solomon Islands', 'Flag of the Solomon Islands.svg', '74'],
    Q686: ['VU', 'ונואטו', 'Vanuatu', 'Flag of Vanuatu.svg', 'bc'],
    Q691: ['PG', 'פפואה גינאה החדשה', 'Papua New Guinea', 'Flag of Papua New Guinea.svg', 'e3'],
    Q695: ['PW', 'פלאו', 'Palau', 'Flag of Palau.svg', '48'],
    Q697: ['NR', 'נאוארו', 'Nauru', 'Flag of Nauru.svg', '30'],
    Q702: ['FM', 'מיקרונזיה', 'Federated States of Micronesia', 'Flag of the Federated States of Micronesia.svg', 'e4'],
    Q709: ['MH', 'איי מרשל', 'Marshall Islands', 'Flag of the Marshall Islands.svg', '2e'],
    Q710: ['KI', 'קיריבטי', 'Kiribati', 'Flag of Kiribati.svg', 'd3'],
    Q711: ['MN', 'מונגוליה', 'Mongolia', 'Flag of Mongolia.svg', '4c'],
    Q712: ['FJ', 'פיג\'י', 'Fiji', 'Flag of Fiji.svg', 'ba'],
    Q717: ['VE', 'ונצואלה', 'Venezuela', 'Flag of Venezuela.svg', '06'],
    Q730: ['SR', 'סורינאם', 'Suriname', 'Flag of Suriname.svg', '60'],
    Q733: ['PY', 'פרגוואי', 'Paraguay', 'Flag of Paraguay.svg', '27'],
    Q734: ['GY', 'גיאנה', 'Guyana', 'Flag of Guyana.svg', '99'],
    Q736: ['EC', 'אקוודור', 'Ecuador', 'Flag of Ecuador.svg', 'e8'],
    Q739: ['CO', 'קולומביה', 'Colombia', 'Flag of Colombia.svg', '21'],
    Q750: ['BO', 'בוליביה', 'Bolivia', 'Flag of Bolivia.svg', '48'],
    Q754: ['TT', 'טרינידד וטובגו', 'Trinidad and Tobago', 'Flag of Trinidad and Tobago.svg', '64'],
    Q757: ['VC', 'סנט וינסנט והגרנדינים', 'Saint Vincent and the Grenadines', 'Flag of Saint Vincent and the Grenadines.svg', '6d'],
    Q760: ['LC', 'סנט לוסיה', 'Saint Lucia', 'Flag of Saint Lucia.svg', '9f'],
    Q763: ['KN', 'סנט קיטס ונוויס', 'Saint Kitts and Nevis', 'Flag of Saint Kitts and Nevis.svg', 'fe'],
    Q766: ['JM', 'ג\'מייקה', 'Jamaica', 'Flag of Jamaica.svg', '0a'],
    Q769: ['GD', 'גרנדה', 'Grenada', 'Flag of Grenada.svg', 'bc'],
    Q774: ['GT', 'גואטמלה', 'Guatemala', 'Flag of Guatemala.svg', 'ec'],
    Q778: ['BS', 'איי בהאמה', 'The Bahamas', 'Flag of the Bahamas.svg', '93'],
    Q781: ['AG', 'אנטיגואה וברבודה', 'Antigua and Barbuda', 'Flag of Antigua and Barbuda.svg', '89'],
    Q783: ['HN', 'הונדורס', 'Honduras', 'Flag of Honduras (1949–2022, 2026–present).svg', '79'],
    Q784: ['DM', 'דומיניקה', 'Dominica', 'Flag of Dominica.svg', 'c4'],
    Q785: ['JE', 'ג\'רזי', 'Jersey', 'Flag of Jersey.svg', '1c'],
    Q786: ['DO', 'הרפובליקה הדומיניקנית', 'Dominican Republic', 'Flag of the Dominican Republic.svg', '9f'],
    Q790: ['HT', 'האיטי', 'Haiti', 'Flag of Haiti.svg', '56'],
    Q792: ['SV', 'אל סלוודור', 'El Salvador', 'Flag of El Salvador.svg', '34'],
    Q794: ['IR', 'איראן', 'Iran', 'Flag of Iran.svg', 'ca'],
    Q796: ['IQ', 'עיראק', 'Iraq', 'Flag of Iraq.svg', 'f6'],
    Q800: ['CR', 'קוסטה ריקה', 'Costa Rica', 'Flag of Costa Rica.svg', 'f2'],
    Q801: ['IL', 'ישראל', 'Israel', 'Flag of Israel.svg', 'd4'],
    Q804: ['PA', 'פנמה', 'Panama', 'Flag of Panama.svg', 'ab'],
    Q805: ['YE', 'תימן', 'Yemen', 'Flag of Yemen.svg', '89'],
    Q810: ['JO', 'ירדן', 'Jordan', 'Flag of Jordan.svg', 'c0'],
    Q811: ['NI', 'ניקרגואה', 'Nicaragua', 'Flag of Nicaragua.svg', '19'],
    Q813: ['KG', 'קירגיזסטן', 'Kyrgyzstan', 'Flag of Kyrgyzstan.svg', 'c7'],
    Q817: ['KW', 'כווית', 'Kuwait', 'Flag of Kuwait.svg', 'aa'],
    Q819: ['LA', 'לאוס', 'Laos', 'Flag of Laos.svg', '56'],
    Q822: ['LB', 'לבנון', 'Lebanon', 'Flag of Lebanon.svg', '59'],
    Q826: ['MV', 'האיים המלדיביים', 'Maldives', 'Flag of Maldives.svg', '0f'],
    Q833: ['MY', 'מלזיה', 'Malaysia', 'Flag of Malaysia.svg', '66'],
    Q836: ['MM', 'מיאנמר', 'Myanmar', 'Flag of Myanmar.svg', '8c'],
    Q837: ['NP', 'נפאל', 'Nepal', 'Flag of Nepal.svg', '9b'],
    Q842: ['OM', 'עומאן', 'Oman', 'Flag of Oman.svg', 'dd'],
    Q843: ['PK', 'פקיסטן', 'Pakistan', 'Flag of Pakistan.svg', '32'],
    Q846: ['QA', 'קטר', 'Qatar', 'Flag of Qatar.svg', '65'],
    Q851: ['SA', 'ערב הסעודית', 'Saudi Arabia', 'Flag of Saudi Arabia.svg', '0d'],
    Q854: ['LK', 'סרי לנקה', 'Sri Lanka', 'Flag of Sri Lanka.svg', '11'],
    Q858: ['SY', 'סוריה', 'Syria', 'Flag of Syria (2025-).svg', '54'],
    Q863: ['TJ', 'טג\'יקיסטן', 'Tajikistan', 'Flag of Tajikistan.svg', 'd0'],
    Q865: ['TW', 'טאיוואן', 'Taiwan', 'Flag of the Republic of China.svg', '72'],
    Q869: ['TH', 'תאילנד', 'Thailand', 'Flag of Thailand.svg', 'a9'],
    Q874: ['TM', 'טורקמניסטן', 'Turkmenistan', 'Flag of Turkmenistan.svg', '1b'],
    Q878: ['AE', 'איחוד האמירויות', 'United Arab Emirates', 'Flag of the United Arab Emirates.svg', 'cb'],
    Q881: ['VN', 'וייטנאם', 'Vietnam', 'Flag of Vietnam.svg', '21'],
    Q884: ['KR', 'קוריאה הדרומית', 'South Korea', 'Flag of South Korea.svg', '09'],
    Q889: ['AF', 'אפגניסטן', 'Afghanistan', 'Flag of the Taliban.svg', '5c'],
    Q902: ['BD', 'בנגלדש', 'Bangladesh', 'Flag of Bangladesh.svg', 'f9'],
    Q912: ['ML', 'מאלי', 'Mali', 'Flag of Mali.svg', '92'],
    Q916: ['AO', 'אנגולה', '', 'Flag of Angola.svg', '9d'],
    Q917: ['BT', 'בהוטן', 'Bhutan', 'Flag of Bhutan.svg', '91'],
    Q921: ['BN', 'ברוניי', 'Brunei', 'Flag of Brunei.svg', '9c'],
    Q924: ['TZ', 'טנזניה', 'Tanzania', 'Flag of Tanzania.svg', '38'],
    Q928: ['PH', 'הפיליפינים', 'Philippines', 'Flag of the Philippines.svg', '99'],
    Q929: ['CF', 'הרפובליקה המרכז-אפריקאית', 'Central African Republic', 'Flag of the Central African Republic.svg', '6f'],
    Q945: ['TG', 'טוגו', 'Togo', 'Flag of Togo (3-2).svg', '7a'],
    Q948: ['TN', 'תוניסיה', 'Tunisia', 'Flag of Tunisia.svg', 'ce'],
    Q953: ['ZM', 'זמביה', 'Zambia', 'Flag of Zambia.svg', '06'],
    Q954: ['ZW', 'זימבבואה', 'Zimbabwe', 'Flag of Zimbabwe.svg', '6a'],
    Q958: ['SS', 'דרום סודאן', 'South Sudan', 'Flag of South Sudan.svg', '7a'],
    Q962: ['BJ', 'בנין', 'Benin', 'Flag of Benin.svg', '0a'],
    Q963: ['BW', 'בוטסואנה', 'Botswana', 'Flag of Botswana.svg', 'fa'],
    Q965: ['BF', 'בורקינה פאסו', 'Burkina Faso', 'Flag of Burkina Faso.svg', '31'],
    Q967: ['BI', 'בורונדי', 'Burundi', 'Flag of Burundi.svg', '50'],
    Q970: ['KM', 'קומורו', 'Comoros', 'Flag of the Comoros.svg', '94'],
    Q971: ['CG', 'הרפובליקה של קונגו', 'Republic of the Congo', 'Flag of the Republic of the Congo.svg', '92'],
    Q974: ['CD', 'קונגו הדמוקרטית', 'Democratic Republic of the Congo', 'Flag of the Democratic Republic of the Congo.svg', '6f'],
    Q977: ['DJ', 'ג\'יבוטי', 'Djibouti', 'Flag of Djibouti.svg', '34'],
    Q983: ['GQ', 'גינאה המשוונית', 'Equatorial Guinea', 'Flag of Equatorial Guinea.svg', '31'],
    Q986: ['ER', 'אריתריאה', 'Eritrea', 'Flag of Eritrea.svg', '29'],
    Q1000: ['GA', 'גבון', 'Gabon', 'Flag of Gabon.svg', '04'],
    Q1005: ['GM', 'גמביה', 'The Gambia', 'Flag of The Gambia.svg', '77'],
    Q1006: ['GN', 'גינאה', 'Guinea', 'Flag of Guinea.svg', 'ed'],
    Q1007: ['GW', 'גינאה ביסאו', 'Guinea-Bissau', 'Flag of Guinea-Bissau.svg', '01'],
    Q1008: ['CI', 'חוף השנהב', 'Ivory Coast', 'Flag of Côte d\'Ivoire.svg', 'fe'],
    Q1009: ['CM', 'קמרון', 'Cameroon', 'Flag of Cameroon.svg', '4f'],
    Q1011: ['CV', 'כף ורדה', 'Cape Verde', 'Flag of Cape Verde (10-17).svg', '65'],
    Q1013: ['LS', 'לסוטו', 'Lesotho', 'Flag of Lesotho.svg', '4a'],
    Q1014: ['LR', 'ליבריה', 'Liberia', 'Flag of Liberia.svg', 'b8'],
    Q1016: ['LY', 'לוב', 'Libya', 'Flag of Libya.svg', '05'],
    Q1019: ['MG', 'מדגסקר', 'Madagascar', 'Flag of Madagascar.svg', 'bc'],
    Q1020: ['MW', 'מלאווי', 'Malawi', 'Flag of Malawi.svg', 'd1'],
    Q1025: ['MR', 'מאוריטניה', 'Mauritania', 'Flag of Mauritania.svg', '43'],
    Q1027: ['MU', 'מאוריציוס', 'Mauritius', 'Flag of Mauritius.svg', '77'],
    Q1028: ['MA', 'מרוקו', 'Morocco', 'Flag of Morocco.svg', '2c'],
    Q1029: ['MZ', 'מוזמביק', 'Mozambique', 'Flag of Mozambique.svg', 'd0'],
    Q1030: ['NA', 'נמיביה', 'Namibia', 'Flag of Namibia.svg', '00'],
    Q1032: ['NE', 'ניז\'ר', 'Niger', 'Flag of Niger.svg', 'f4'],
    Q1033: ['NG', 'ניגריה', 'Nigeria', 'Flag of Nigeria.svg', '79'],
    Q1036: ['UG', 'אוגנדה', 'Uganda', 'Flag of Uganda.svg', '4e'],
    Q1037: ['RW', 'רואנדה', 'Rwanda', 'Flag of Rwanda.svg', '17'],
    Q1039: ['ST', 'סאו טומה ופרינסיפה', 'São Tomé and Príncipe', 'Flag of São Tomé and Príncipe.svg', '0a'],
    Q1041: ['SN', 'סנגל', 'Senegal', 'Flag of Senegal.svg', 'fd'],
    Q1042: ['SC', 'סיישל', 'Seychelles', 'Flag of Seychelles.svg', 'fc'],
    Q1044: ['SL', 'סיירה לאון', 'Sierra Leone', 'Flag of Sierra Leone.svg', '17'],
    Q1045: ['SO', 'סומליה', 'Somalia', 'Flag of Somalia.svg', 'a0'],
    Q1049: ['SD', 'סודאן', 'Sudan', 'Flag of Sudan.svg', '01'],
    Q1050: ['SZ', 'אסוואטיני', 'Eswatini', 'Flag of Eswatini.svg', 'fb'],
    Q1065: ['UN', 'האומות המאוחדות', 'United Nations', 'Flag of the United Nations.svg', '2f'],
    Q1183: ['PR', 'פוארטו ריקו', 'Puerto Rico', 'Flag of Puerto Rico.svg', '28'],
    Q1246: ['XK', 'קוסובו', 'Kosovo', 'Flag of Kosovo.svg', '1f'],
    Q1410: ['GI', 'גיברלטר', 'Gibraltar', 'Flag of Gibraltar.svg', '02'],
    Q3769: ['GF', 'גיאנה הצרפתית', 'French Guiana', 'Flag of France.svg', 'c3'],
    Q4628: ['FO', 'איי פארו', 'Faroe Islands', 'Flag of the Faroe Islands.svg', '3c'],
    Q5689: ['AX', 'אולנד', 'Åland', 'Flag of Åland.svg', '52'],
    Q5785: ['KY', 'איי קיימן', 'Cayman Islands', 'Flag of the Cayman Islands.svg', '0f'],
    Q6250: ['EH', 'סהרה המערבית', 'Western Sahara', '', ''],
    Q8268: ['EZ', 'גוש האירו', 'eurozone', 'Flag of euro.svg', 'ae'],
    Q8646: ['HK', 'הונג קונג', 'Hong Kong', 'Flag of Hong Kong.svg', '5b'],
    Q9648: ['FK', 'איי פוקלנד', 'Falkland Islands', 'Flag of the Falkland Islands.svg', '83'],
    Q9676: ['IM', 'האי מאן', 'Isle of Man', 'Flag of the Isle of Man.svg', 'bc'],
    Q11703: ['VI', 'איי הבתולה של ארצות הברית', 'United States Virgin Islands', 'Flag of the United States Virgin Islands.svg', 'f8'],
    Q13353: ['MS', 'מונטסראט', 'Montserrat', 'Flag of Montserrat.svg', 'd0'],
    Q14773: ['MO', 'מקאו', 'Macau', 'Flag of Macau.svg', '63'],
    Q16635: ['GU', 'גואם', 'Guam', 'Flag of Guam.svg', '07'],
    Q16641: ['AS', 'סמואה האמריקנית', 'American Samoa', 'Flag of American Samoa.svg', '87'],
    Q16644: ['MP', 'איי מריאנה הצפוניים', 'Northern Mariana Islands', 'Flag of the Northern Mariana Islands.svg', 'e0'],
    Q16645: ['UM', 'איים קטנים מרוחקים של ארצות הברית', 'United States Minor Outlying Islands', 'Flag of the United States.svg', 'a4'],
    Q17012: ['GP', 'גוואדלופ', 'Guadeloupe', 'Flag of France.svg', 'c3'],
    Q17054: ['MQ', 'מרטיניק', 'Martinique', 'Flag-of-Martinique.svg', '27'],
    Q17063: ['YT', 'מיוט', 'Mayotte', 'Flag of Mayotte (Local).svg', '4f'],
    Q17070: ['RE', 'ראוניון', 'Réunion', 'Flag of France.svg', 'c3'],
    Q18221: ['TC', 'איי טרקס וקייקוס', 'Turks and Caicos Islands', 'Flag of the Turks and Caicos Islands.svg', 'a0'],
    Q21203: ['AW', 'ארובה', 'Aruba', 'Flag of Aruba.svg', 'f6'],
    Q23334: ['', 'אבחזיה', 'Abkhazia', '', ''],
    Q23408: ['BV', 'בובה', 'Bouvet Island', 'Flag of Norway.svg', 'd9'],
    Q23427: ['', 'דרום אוסטיה', 'South Ossetia', 'Flag of South Ossetia.svg', '12'],
    Q23635: ['BM', 'ברמודה', 'Bermuda', 'Flag of Bermuda.svg', 'bf'],
    Q23681: ['', 'צפון קפריסין', 'Northern Cyprus', 'Flag of the Turkish Republic of Northern Cyprus.svg', '1e'],
    Q25228: ['AI', 'אנגווילה', 'Anguilla', 'Flag of Anguilla.svg', 'b4'],
    Q25230: ['GG', 'גרנזי', 'Guernsey', 'Flag of Guernsey.svg', 'fa'],
    Q25279: ['CW', 'קוראסאו', 'Curaçao', 'Flag of Curaçao.svg', 'b1'],
    Q25305: ['VG', 'איי הבתולה הבריטיים', 'British Virgin Islands', 'Flag of the British Virgin Islands.svg', '42'],
    Q25362: ['BL', 'סן ברתלמי', 'Saint Barthélemy', 'Flag of Saint Barthélemy (local).svg', 'b4'],
    Q26273: ['SX', 'סנט מארטן', 'Sint Maarten', 'Flag of Sint Maarten.svg', 'd3'],
    Q26988: ['CK', 'איי קוק', 'Cook Islands', 'Flag of the Cook Islands.svg', '35'],
    Q27561: ['BQ', 'הולנד הקריבית', 'Caribbean Netherlands', '', ''],
    Q29999: ['NL', 'הולנד', 'Kingdom of the Netherlands', 'Flag of the Netherlands.svg', '20'],
    Q30971: ['PF', 'פולינזיה הצרפתית', 'French Polynesia', 'Flag of French Polynesia.svg', 'db'],
    Q31057: ['NF', 'נורפוק', 'Norfolk Island', 'Flag of Norfolk Island.svg', '48'],
    Q31063: ['CX', 'חג המולד', 'Christmas Island', 'Flag of Christmas Island.svg', '67'],
    Q33788: ['NC', 'קלדוניה החדשה', 'New Caledonia', 'Flag of FLNKS.svg', '66'],
    Q34020: ['NU', 'ניואה', 'Niue', 'Flag of Niue.svg', '01'],
    Q34617: ['PM', 'סן-פייר ומיקלון', 'Saint Pierre and Miquelon', 'Flag of Saint-Pierre and Miquelon.svg', '74'],
    Q34754: ['', 'סומלילנד', 'Somaliland', 'Flag of Somaliland.svg', '4d'],
    Q35086: ['GS', 'איי ג\'ורג\'יה הדרומית ואיי סנדוויץ\' הדרומיים', 'South Georgia and the South Sandwich Islands', 'Flag of South Georgia and the South Sandwich Islands.svg', 'ed'],
    Q35555: ['WF', 'ואליס ופוטונה', 'Wallis and Futuna', 'Flag of Wallis and Futuna.svg', 'd2'],
    Q35672: ['PN', 'פיטקרן', 'Pitcairn Islands', 'Flag of the Pitcairn Islands.svg', '88'],
    Q36004: ['CC', 'איי קוקוס', 'Cocos (Keeling) Islands', 'Flag of Australia (converted).svg', '88'],
    Q36823: ['TK', 'טוקלאו', 'Tokelau', 'Flag of Tokelau.svg', '8e'],
    Q40362: ['', 'הרפובליקה הסהראווית', 'Sahrawi Arab Democratic Republic', 'Flag of the Sahrawi Arab Democratic Republic.svg', '26'],
    Q43448: ['IO', 'הטריטוריה הבריטית באוקיינוס ההודי', 'British Indian Ocean Territory', 'Flag of the Commissioner of the British Indian Ocean Territory.svg', '65'],
    Q47863: ['MI', 'אטול מידוויי', 'Midway Atoll', '', ''],
    Q126125: ['MF', 'סן מרטן', 'Saint-Martin', 'Flag of France.svg', 'c3'],
    Q129003: ['TF', 'הארצות הדרומיות והאנטארקטיות של צרפת', 'French Southern and Antarctic Lands', 'Flag of the French Southern and Antarctic Lands.svg', 'a7'],
    Q131008: ['JT', 'אטול ג\'ונסטון', 'Johnston Atoll', 'Flag of the United States.svg', 'a4'],
    Q131198: ['HM', 'האי הרד ואיי מקדונלד', 'Heard Island and McDonald Islands', 'Flag of Australia (converted).svg', '88'],
    Q161258: ['CP', 'קליפרטון', 'Clipperton Island', 'Flag of France.svg', 'c3'],
    Q165783: ['BQ', 'הטריטוריה הבריטית באנטארקטיקה', 'British Antarctic Territory', 'Flag of the British Antarctic Territory.svg', 'fd'],
    Q184851: ['DG', 'דייגו גרסיה', '', 'Flag of the British Indian Ocean Territory 2025.svg', '12'],
    Q189999: ['NQ', 'ארץ המלכה מוד', 'Queen Maud Land', 'Flag of Norway (state).svg', '04'],
    Q192184: ['SH', 'סנט הלנה, אסנשן וטריסטן דה קונה', 'Saint Helena, Ascension and Tristan da Cunha', 'Flag of the United Kingdom (1-2).svg', 'a5'],
    Q219060: ['PS', 'פלסטין', 'Palestine', 'Flag of Palestine.svg', '00'],
    Q842829: ['SJ', '', 'Svalbard and Jan Mayen', 'Flag of Norway.svg', 'd9'],
    Q907112: ['', 'טרנסניסטריה', 'Transnistria', 'Flag of Transnistria (state).svg', 'bc'],
    Q3405693: ['CQ', 'סרק', 'Sark', 'Flag of Sark.svg', '64'],
    Q28868874: ['EA', '', 'Ceuta and Melilla', '', ''],
    Q31890709: ['AC', '', 'Ascension', 'Flag of Ascension Island.svg', '65'],
    Q34625512: ['TA', '', 'Tristan da Cunha', 'Flag of Tristan da Cunha.svg', '89'],
  };

  // Other names a headline may use for a place.
  const ALIASES = {
    Q30: ['ארה"ב', 'ארה״ב', 'אמריקה', 'U.S.', 'US', 'American'],
    Q145: ['בריטניה', 'הבריטי', 'Britain', 'UK', 'British'],
    Q148: ['סין', 'Chinese'],
    Q1246: ['Kosovo'],
    Q23681: ['צפון קפריסין', 'קפריסין', 'Turkish Cypriot', 'Cyprus'],
    Q974: ['קונגו', 'DR Congo', 'DRC'],
    Q878: ['איחוד האמירויות', 'UAE', 'Emirati'],
  };

  /* ---------- Small helpers ---------- */

  const pad2 = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
  const dayKey = date => ymd(date.getFullYear(), date.getMonth(), date.getDate());
  const monthIndex = name => MONTHS.indexOf(String(name || '').trim().toLowerCase());
  const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
  const unique = list => [...new Set(list.filter(Boolean))];

  function validDay(y, m, d) {
    const date = new Date(Date.UTC(y, m, d));
    return m >= 0 && date.getUTCFullYear() === y && date.getUTCMonth() === m && date.getUTCDate() === d;
  }

  const flagName = file => encodeURIComponent(String(file).replace(/ /g, '_')).replace(/'/g, '%27');

  // A flag's picture, 120 pixels wide (one of the sizes Wikimedia keeps ready), straight from its
  // image server; flagFallbackUrl asks Commons by name, which also follows a renamed file.
  function flagUrl(country, width = 120) {
    if (!country || !country.flag) return '';
    const name = flagName(country.flag);
    if (!/^[0-9a-f]{2}$/.test(country.flagHash || '')) return flagFallbackUrl(country, width);
    return `${COMMONS_THUMB}${country.flagHash[0]}/${country.flagHash}/${name}/${width}px-${name}${/\.svg$/i.test(country.flag) ? '.png' : ''}`;
  }
  const flagFallbackUrl = (country, width = 120) => (country && country.flag ? `${COMMONS_FILE}${flagName(country.flag)}?width=${width}` : '');

  /* ---------- Wikitext ---------- */

  function stripNoise(text) {
    return String(text || '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<ref\b[^>]*\/>/gi, '')
      .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
      .replace(/<br\s*\/?>/gi, ' ');
  }

  // A template's parameters, split at its own pipes (a link's pipe stays in its parameter).
  function templateParams(body) {
    const parts = [];
    let depth = 0;
    let current = '';
    for (let i = 0; i < body.length; i++) {
      const two = body.slice(i, i + 2);
      if (two === '[[') {
        depth++;
        current += two;
        i++;
      } else if (two === ']]' && depth > 0) {
        depth--;
        current += two;
        i++;
      } else if (body[i] === '|' && depth === 0) {
        parts.push(current);
        current = '';
      } else {
        current += body[i];
      }
    }
    parts.push(current);
    return parts;
  }

  // The few templates these pages use, as the words they show; any other template goes.
  function renderTemplate(body) {
    const [rawName, ...params] = templateParams(body);
    const name = rawName.trim().toLowerCase().replace(/_/g, ' ');
    const named = {};
    const positional = [];
    for (const param of params) {
      const pair = /^\s*([\w -]+?)\s*=([\s\S]*)$/.exec(param);
      if (pair && !param.trim().startsWith('[[')) named[pair[1].toLowerCase()] = pair[2].trim();
      else positional.push(param.trim());
    }
    // {{ill|English title|lt=shown words|sl|Slovene title}}: a link to an article that may not exist yet.
    if (/^(?:ill|ill2|interlanguage link(?: multi)?|link-interwiki)$/.test(name)) {
      const title = positional[0] || '';
      return title ? `[[${title}|${named.lt || title}]]` : '';
    }
    if (/^(?:nowrap|small|smaller|big|larger|nobold|noitalic|resize)$/.test(name)) return positional[positional.length - 1] || '';
    if (name === 'lang' || name === 'langx') return positional[1] || '';
    if (/^(?:flag|flagcountry|flagu|flaglink)$/.test(name)) return positional[0] ? `[[${positional[0]}]]` : '';
    if (name === 'nbsp') return ' ';
    if (/^(?:ndash|snd|spaced ndash|spaced en dash)$/.test(name)) return ' – ';
    if (name === 'mdash') return '—';
    if (name === 'abbr' || name === 'abbrlink') return positional[0] || '';
    return '';
  }

  function expandTemplates(text) {
    let out = text;
    for (let i = 0; i < 12 && out.includes('{{'); i++) {
      const next = out.replace(/\{\{([^{}]*)\}\}/g, (_, body) => renderTemplate(body));
      if (next === out) break;
      out = next;
    }
    return out.replace(/\{\{|\}\}/g, '');
  }

  const LINK = /\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g;

  // An English Wikipedia article's title from a link's target; '' for files, categories and links
  // to other wikis.
  function articleTitle(target) {
    const title = String(target || '').replace(/_/g, ' ').replace(/#.*$/, '').replace(/\s+/g, ' ').trim();
    if (!title || /^:?(?:[a-z]{2,3}(?:-[a-z]+)?|file|image|category|wikt|wiktionary|commons|w|d|s):/i.test(title)) return '';
    return title.charAt(0).toUpperCase() + title.slice(1);
  }

  // Wikitext as plain words: links become the words they show, markup goes.
  function plainText(text) {
    return String(text || '')
      .replace(LINK, (_, target, label) => (label ? label : target.replace(/^:/, '')))
      .replace(/'{2,}/g, '')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&ndash;/g, '–')
      .replace(/&mdash;/g, '—')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* ---------- Dates ---------- */

  // Words that make a date a guess or a deadline rather than the day of the vote.
  const UNSURE = /\b(?:by|before|until|no later than|not later than|expected|tentative(?:ly)?|scheduled for|around|about|circa|early|mid|late|between|tbd|tba|proposed|planned|or)\b|\?/i;

  function span(year, m1, d1, m2 = m1, d2 = d1) {
    if (m1 < 0 || m2 < 0) return null;
    const endYear = m2 < m1 ? year + 1 : year;
    if (!validDay(year, m1, d1) || !validDay(endYear, m2, d2)) return null;
    return { start: ymd(year, m1, d1), end: ymd(endYear, m2, d2), precision: 'day' };
  }

  function monthSpan(year, month) {
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return { start: ymd(year, month, 1), end: ymd(year, month, last), precision: 'month' };
  }

  // "5 December", "3–8 March", "30 November – 1 December", "16 March, 18 June, and 16 October",
  // "December 5", or just a month; each vote's days as { start, end, precision }.
  function dateSpans(text, year, fallbackMonth = -1) {
    const clean = String(text || '').replace(/&ndash;|&mdash;|[—−-]/g, '–').replace(/\s+/g, ' ');
    const re = new RegExp(`(\\d{1,2})\\s+(${MONTH_RE})\\s*–\\s*(\\d{1,2})\\s+(${MONTH_RE})|(\\d{1,2})\\s*–\\s*(\\d{1,2})\\s+(${MONTH_RE})|(\\d{1,2})\\s+(${MONTH_RE})|(${MONTH_RE})\\s+(\\d{1,2})(?:\\s*–\\s*(\\d{1,2}))?`, 'gi');
    const spans = [];
    for (const m of clean.matchAll(re)) {
      let found = null;
      if (m[1]) found = span(year, monthIndex(m[2]), +m[1], monthIndex(m[4]), +m[3]);
      else if (m[5]) found = span(year, monthIndex(m[7]), +m[5], monthIndex(m[7]), +m[6]);
      else if (m[8]) found = span(year, monthIndex(m[9]), +m[8]);
      else if (m[10]) found = span(year, monthIndex(m[10]), +m[11], monthIndex(m[10]), m[12] ? +m[12] : +m[11]);
      if (found && !spans.some(s => s.start === found.start)) spans.push(found);
    }
    if (spans.length) return spans;
    const months = unique([...clean.matchAll(new RegExp(`\\b(${MONTH_RE})\\b`, 'gi'))].map(m => monthIndex(m[1]))).filter(m => m >= 0);
    if (months.length) return [monthSpan(year, months[0])];
    return fallbackMonth >= 0 ? [monthSpan(year, fallbackMonth)] : [];
  }

  /* ---------- What is elected ---------- */

  const KIND_TESTS = [
    ['referendum', /referend|plebiscit|popular (?:vote|initiative|consultation)|\brecall\b|independence vote/i],
    ['president', /presiden|head of state|governor-general/i],
    ['parliament', /parliament|assembl|congress|senate|\bhouse\b|chamber|council of states|national council|legislat|\bdiet\b|duma|majlis|mejlis|sejm|cortes|riksdag|storting|folketing|althing|eduskunta|knesset|bundestag|bundesrat|nationalrat|lok sabha|rajya sabha|seimas|saeima|riigikogu|sabor|skupština|verkhovna|sangsad|jirga|\bfono\b|oireachtas|dáil|seanad|tweede kamer|general election|legco|\byuan\b|people's congress|constituent|\bkhural\b|kurultai|\bhural\b|^states\b|chief pleas|house of keys/i],
    // Switzerland's Federal Council is its government, which its parliament elects.
    ['government', /federal council|council of ministers|\bcabinet\b/i],
    ['leader', /supreme leader|monarch|\bking\b|\bemir\b|sultan|prime minister|chancellor|premier|chief executive|head of government|state affairs|chief minister/i],
    ['local', /\blocal\b|municipal|regional|provincial|gubernatorial|governor|mayor|\bcounty\b|prefectur|cantonal|\bdistrict\b|state legislat|state elections?\b/i],
  ];
  const LOCAL_WORDS = /\b(?:regional|provincial|municipal|local|county|district|prefectural|cantonal)\b|state (?:legislat|assembl|parliament|election)/i;

  function kindsOf(office, titles = []) {
    const text = `${office} ${titles.join(' ')}`;
    let kinds = KIND_TESTS.filter(([, re]) => re.test(text)).map(([kind]) => kind);
    // A regional assembly or a governor isn't the country's parliament or president.
    if (kinds.includes('local') && LOCAL_WORDS.test(office)) kinds = kinds.filter(kind => kind !== 'parliament' && kind !== 'president');
    if (kinds.includes('president') || kinds.includes('parliament')) kinds = kinds.filter(kind => kind !== 'leader' && kind !== 'government');
    return kinds.length ? kinds : ['other'];
  }

  function roundOf(text) {
    const m = /\b(\d)(?:st|nd|rd|th)\s+round\b/i.exec(text) || /\b(first|second|third)\s+round\b/i.exec(text);
    if (m) return { 1: 1, 2: 2, 3: 3, first: 1, second: 2, third: 3 }[m[1].toLowerCase()] || 0;
    return /run-?off/i.test(text) ? 2 : 0;
  }

  // Common offices in Hebrew; an office with anything else keeps its English words.
  const OFFICES_HE = [
    [/^presidency$|^president$/i, 'נשיא'],
    [/^vice[- ]president$/i, 'סגן נשיא'],
    [/^parliament$/i, 'הפרלמנט'],
    [/^(?:national )?legislature$/i, 'בית המחוקקים'],
    [/^national assembly$/i, 'האספה הלאומית'],
    [/^legislative assembly$/i, 'האספה המחוקקת'],
    [/^constituent assembly$/i, 'האספה המכוננת'],
    [/^people's assembly$/i, 'אספת העם'],
    [/^assembly of the republic$/i, 'אספת הרפובליקה'],
    [/^(?:house of )?assembly$/i, 'האספה'],
    [/^house of representatives$/i, 'בית הנבחרים'],
    [/^house of commons$/i, 'בית הנבחרים'],
    [/^house of councillors$/i, 'בית היועצים'],
    [/^house of peoples' representatives$/i, 'בית נציגי העמים'],
    [/^house of keys$/i, 'בית המפתחות'],
    [/^senate$/i, 'הסנאט'],
    [/^chamber of deputies$/i, 'לשכת הצירים'],
    [/^congress of deputies$/i, 'קונגרס הצירים'],
    [/^people's national assembly$/i, 'אספת העם הלאומית'],
    [/^state duma$/i, 'הדומה הממלכתית'],
    [/^sejm$/i, 'הסיים'],
    [/^bundestag$/i, 'הבונדסטאג'],
    [/^lok sabha$/i, 'לוק סבהה'],
    [/^rajya sabha$/i, 'רג׳יה סבהה'],
    [/^kurultai$/i, 'הקורולטאי'],
    [/^(?:national )?congress$/i, 'הקונגרס'],
    [/^national council$/i, 'המועצה הלאומית'],
    [/^federal council$/i, 'המועצה הפדרלית'],
    [/^legislative council$/i, 'המועצה המחוקקת'],
    [/^council of states$/i, 'מועצת המדינות'],
    [/^knesset$/i, 'הכנסת'],
    [/^supreme leader$/i, 'המנהיג העליון'],
    [/^prime minister$/i, 'ראש הממשלה'],
    [/^governors?$/i, 'מושלים'],
    [/^mayors?$/i, 'ראשי ערים'],
    [/^(?:local|municipal)(?: (?:elections?|councils?|governments?))?$/i, 'הרשויות המקומיות'],
    [/^regional(?: (?:elections?|councils?|assembl(?:y|ies)))?$/i, 'השלטון האזורי'],
    [/^constitutional referendum$/i, 'משאל עם על החוקה'],
    [/^independence referendum$/i, 'משאל עם על עצמאות'],
    [/^referend(?:um|a)$/i, 'משאל עם'],
    [/^referendums$/i, 'משאלי עם'],
  ];

  function officeHebrew(office) {
    const base = String(office || '').replace(/\([^)]*\)/g, '').trim();
    if (!base) return '';
    const parts = base.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map(part => part.trim()).filter(Boolean);
    const words = parts.map(part => (OFFICES_HE.find(([re]) => re.test(part)) || [])[1]);
    if (!words.length || words.some(word => !word)) return '';
    return words.length > 1 ? `${words.slice(0, -1).join(', ')} ו${words[words.length - 1]}` : words[0];
  }

  // The Hebrew words for an election: its title, its round and its office. An indirect one (by a
  // parliament or an electoral college) is "בחירת נשיא", not "בחירות לנשיאות".
  function describe(entry) {
    const kinds = new Set(entry.kinds || []);
    const vice = /^vice[- ]president$/i.test(String(entry.office || '').replace(/\([^)]*\)/g, '').trim());
    let title;
    if (vice) title = 'בחירת סגן נשיא';
    else if (kinds.has('president') && kinds.has('parliament')) title = 'בחירות לנשיאות ולפרלמנט';
    else if (kinds.has('president')) title = entry.indirect ? 'בחירת נשיא' : 'בחירות לנשיאות';
    else if (kinds.has('parliament')) title = entry.indirect ? 'בחירות עקיפות לפרלמנט' : 'בחירות לפרלמנט';
    else if (kinds.has('referendum')) title = 'משאל עם';
    else if (kinds.has('government')) title = 'בחירת ממשלה';
    else if (kinds.has('leader')) title = 'בחירת מנהיג';
    else if (kinds.has('local')) title = 'בחירות מקומיות';
    else title = 'בחירות';
    if (kinds.has('referendum') && title !== 'משאל עם') title += ' ומשאל עם';
    return {
      title,
      round: ['', 'סיבוב ראשון', 'סיבוב שני', 'סיבוב שלישי'][entry.round] || '',
      office: officeHebrew(entry.office),
    };
  }

  /* ---------- The calendar pages ---------- */

  function parseContent(raw) {
    let text = String(raw || '').trim();
    const cancelled = /<(?:s|del|strike)\b/i.test(text);
    // The calendar writes places that aren't UN members (Northern Cyprus, Transnistria) in italics.
    const disputed = /^'{2}(?!')/.test(text) || /^'{5}/.test(text);
    text = text.replace(/<\/?(?:s|del|strike|small|big|span|sup|sub|abbr)\b[^>]*>/gi, '').replace(/'{2,}/g, '').trim();
    const links = [...text.matchAll(LINK)];
    if (!links.length) {
      const plain = plainText(text);
      if (!plain) return null;
      const [place, ...rest] = plain.split(',');
      return { countryText: place.trim(), countryPage: '', office: rest.join(',').trim(), articles: [], disputed, cancelled };
    }
    const first = links[0];
    const before = plainText(text.slice(0, first.index)).replace(/[,:;–\s]+$/, '').trim();
    let countryText;
    let countryPage;
    let rest;
    if (before) {
      countryText = before;
      countryPage = '';
      rest = text.slice(first.index);
    } else {
      countryText = plainText(first[0]);
      countryPage = articleTitle(first[1]);
      rest = text.slice(first.index + first[0].length);
    }
    rest = rest.replace(/^\s*[,:;–-]\s*/, '');
    const articles = [];
    for (const link of rest.matchAll(LINK)) {
      const title = articleTitle(link[1]);
      if (title && !articles.some(article => article.title === title)) articles.push({ title, text: plainText(link[0]) });
    }
    const office = plainText(rest).replace(/^[,:;\s]+|[,:;\s]+$/g, '');
    if (!countryText) return null;
    return { countryText, countryPage, office, articles, disputed, cancelled };
  }

  function makeEntry(p) {
    const titles = p.articles.map(article => article.title);
    const key = p.articles[0] ? p.articles[0].title : `${p.countryText}|${p.office}`;
    return {
      id: [key, p.span ? p.span.start : p.year, p.part || ''].join('|'),
      year: p.year,
      start: p.span ? p.span.start : null,
      end: p.span ? p.span.end : null,
      precision: p.span ? p.span.precision : 'year',
      approx: Boolean(p.approx),
      dateText: p.dateText,
      countryText: p.countryText,
      countryPage: p.countryPage,
      office: p.office,
      kinds: kindsOf(p.office, titles),
      round: roundOf(`${p.office} ${p.articles.map(article => article.text).join(' ')}`),
      indirect: p.section === 'indirect',
      disputed: p.disputed,
      cancelled: p.cancelled,
      articles: p.articles,
      part: p.part,
      parts: p.parts,
    };
  }

  // One year's "national electoral calendar" page (its wikitext) as a list of elections. A line is
  // "* 5 December: [[Elections in X|X]], [[2026 X presidential election|President]]"; a date line
  // without elections has them as sub-bullets ("** …"); sections are months, "Unknown date" and
  // "Indirect elections".
  function parseCalendar(wikitext, year) {
    const lines = expandTemplates(stripNoise(wikitext)).split('\n');
    const entries = [];
    let section = null;
    let parentDate = '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      const heading = /^(={2,6})\s*(.+?)\s*\1\s*$/.exec(line);
      if (heading) {
        if (heading[1].length === 2) {
          const name = plainText(heading[2]);
          const month = monthIndex(name);
          if (month >= 0) section = { kind: 'month', month };
          else if (/unknown|undated|to be (?:announced|determined)|\btba\b|\btbd\b|no date|date not|unscheduled/i.test(name)) section = { kind: 'unknown', month: -1 };
          else if (/indirect/i.test(name)) section = { kind: 'indirect', month: -1 };
          else section = null;
        }
        parentDate = '';
        continue;
      }
      if (!section) continue;
      const bullet = /^([*#]+)\s*(.*)$/.exec(line);
      if (!bullet || !bullet[2].trim()) continue;
      const depth = bullet[1].length;
      const body = bullet[2].trim();
      if (depth === 1) parentDate = '';
      let dateText = '';
      let content = body;
      const dated = /^([^[\]{}:]*?):\s*(.*)$/.exec(body);
      if (dated && (/\d/.test(dated[1]) || new RegExp(`\\b(?:${MONTH_RE})\\b`, 'i').test(dated[1]) || /unknown|\btba\b|\btbd\b/i.test(dated[1]))) {
        dateText = plainText(dated[1]);
        content = dated[2];
      }
      if (dateText && !content.trim()) {
        parentDate = dateText;
        continue;
      }
      if (!dateText && depth > 1) dateText = parentDate;
      const parsed = parseContent(content);
      if (!parsed) continue;
      let spans = dateText || section.month >= 0 ? dateSpans(dateText, year, section.month) : [];
      const approx = !dateText || UNSURE.test(dateText) || spans.some(s => s.precision !== 'day');
      if (!spans.length) spans = [null];
      spans.forEach((found, index) => entries.push(makeEntry({
        ...parsed, year, dateText, span: found, approx: approx || !found, section: section.kind,
        part: spans.length > 1 ? index + 1 : 0, parts: spans.length,
      })));
    }
    return entries;
  }

  const calendarTitle = year => `${year} national electoral calendar`;
  const calendarUrl = year => `https://en.wikipedia.org/wiki/${encodeURIComponent(calendarTitle(year).replace(/ /g, '_'))}`;

  /* ---------- Wikipedia and Wikidata ---------- */

  function jsonGetter(fetchText) {
    return async url => {
      const result = await fetchText(url);
      if (!result || !result.ok) throw new Error(`HTTP ${result ? result.status : 0}`);
      return JSON.parse(result.text);
    };
  }

  async function calendarWikitext(year, getJson) {
    const data = await getJson(`${EN_API}?action=parse&format=json&formatversion=2&prop=wikitext&redirects=1&origin=*&page=${encodeURIComponent(calendarTitle(year))}`);
    if (data.error) {
      if (data.error.code === 'missingtitle') return null;
      throw new Error(data.error.info || data.error.code);
    }
    return data.parse && typeof data.parse.wikitext === 'string' ? data.parse.wikitext : null;
  }

  // English Wikipedia articles by the titles links use (following redirects): their final title,
  // their Wikidata id and their Hebrew article. Titles without an article are left out.
  async function wikipediaPages(titles, getJson) {
    const pages = new Map();
    for (const batch of chunks(unique(titles), 50)) {
      const data = await getJson(`${EN_API}?action=query&format=json&formatversion=2&redirects=1&prop=pageprops%7Clanglinks&ppprop=wikibase_item&lllang=he&lllimit=max&origin=*&titles=${encodeURIComponent(batch.join('|'))}`);
      const query = data.query || {};
      const normalized = new Map((query.normalized || []).map(item => [item.from, item.to]));
      const redirects = new Map((query.redirects || []).map(item => [item.from, item.to]));
      const byTitle = new Map((query.pages || []).map(page => [page.title, page]));
      for (const title of batch) {
        const name = normalized.get(title) || title;
        const page = byTitle.get(redirects.get(name) || name);
        if (!page || page.missing || page.invalid) continue;
        const he = (page.langlinks || []).find(link => link.lang === 'he');
        pages.set(title, { title: page.title, qid: (page.pageprops && page.pageprops.wikibase_item) || '', he: he ? he.title || he['*'] || '' : '' });
      }
    }
    return pages;
  }

  // Every address is written fully encoded ("|" as %7C): Android's URL parser refuses a raw "|".
  async function wikidataEntities(ids, getJson, props, size = 50) {
    const entities = {};
    for (const batch of chunks(unique(ids), size)) {
      const data = await getJson(`${WIKIDATA_API}?action=wbgetentities&format=json&origin=*&props=${encodeURIComponent(props)}&languages=he%7Cen&ids=${encodeURIComponent(batch.join('|'))}`);
      Object.assign(entities, data.entities || {});
    }
    return entities;
  }

  // The ids a statement points to, the preferred ones first and the deprecated ones left out.
  function claimIds(entity, property) {
    const claims = (entity && entity.claims && entity.claims[property]) || [];
    return claims
      .filter(claim => claim.rank !== 'deprecated' && claim.mainsnak && claim.mainsnak.datavalue && claim.mainsnak.datavalue.value)
      .sort((a, b) => (b.rank === 'preferred') - (a.rank === 'preferred'))
      .map(claim => claim.mainsnak.datavalue.value.id)
      .filter(Boolean);
  }

  const labelOf = (entity, lang) => (entity && entity.labels && entity.labels[lang] ? entity.labels[lang].value : '');

  // Each election's place (Hebrew name, flag), its articles (with the Hebrew one) and, with
  // `full`, its winners. The place is the election article's country, else the one its "Elections
  // in X" page names, else the page its place name leads to ("Northern Cyprus").
  async function enrich(entries, getJson, { full = false } = {}) {
    const pages = await wikipediaPages(entries.flatMap(entry => [...entry.articles.map(article => article.title), entry.countryPage]), getJson);
    const countryPages = unique(entries.map(entry => pages.get(entry.countryPage)).filter(Boolean).map(page => page.qid));
    const placeItems = await wikidataEntities(countryPages, getJson, 'claims');
    // Election items can be large (candidates, results), so they're asked for a few at a time.
    const electionItems = full
      ? await wikidataEntities(entries.flatMap(entry => entry.articles.map(article => (pages.get(article.title) || {}).qid)), getJson, 'claims', 10)
      : {};

    const placeOf = entry => {
      for (const article of entry.articles) {
        const page = pages.get(article.title);
        const ids = page ? claimIds(electionItems[page.qid], 'P17') : [];
        if (ids.length === 1) return ids[0];
      }
      const page = pages.get(entry.countryPage);
      if (page && page.qid) {
        if (COUNTRIES[page.qid]) return page.qid;
        const ids = claimIds(placeItems[page.qid], 'P17');
        if (ids.length) return ids[0];
      }
      return '';
    };
    for (const entry of entries) entry.placeQid = placeOf(entry);
    const unresolved = entries.filter(entry => !entry.placeQid);
    if (unresolved.length) {
      const byName = await wikipediaPages(unresolved.map(entry => entry.countryText), getJson);
      for (const entry of unresolved) entry.placeQid = (byName.get(entry.countryText) || {}).qid || '';
    }

    const winnersOf = entry => unique(entry.articles.flatMap(article => {
      const page = pages.get(article.title);
      return page ? claimIds(electionItems[page.qid], 'P991') : [];
    }));
    const wanted = unique(entries.flatMap(entry => [COUNTRIES[entry.placeQid] ? '' : entry.placeQid, ...winnersOf(entry)]));
    const labels = wanted.length ? await wikidataEntities(wanted, getJson, 'labels') : {};

    for (const entry of entries) {
      const qid = entry.placeQid;
      const known = COUNTRIES[qid];
      entry.country = known
        ? { qid, iso: known[0], name: known[1] || known[2] || entry.countryText, en: known[2] || entry.countryText, flag: known[3], flagHash: known[4] }
        : { qid, iso: '', name: labelOf(labels[qid], 'he') || entry.countryText, en: labelOf(labels[qid], 'en') || entry.countryText, flag: '', flagHash: '' };
      delete entry.placeQid;
      entry.articles = entry.articles.map(article => {
        const page = pages.get(article.title);
        return page ? { title: page.title, text: article.text, qid: page.qid, he: page.he } : { title: article.title, text: article.text, missing: true };
      });
      const country = pages.get(entry.countryPage);
      if (country) entry.countryPage = country.title;
      entry.winners = winnersOf(entry).map(id => ({ qid: id, name: labelOf(labels[id], 'he') || labelOf(labels[id], 'en'), en: labelOf(labels[id], 'en') })).filter(winner => winner.name);
    }
  }

  /* ---------- The list ---------- */

  function compareEntries(a, b) {
    if (a.start && b.start) return a.start.localeCompare(b.start) || a.country.name.localeCompare(b.country.name, 'he');
    if (a.start || b.start) return a.start ? -1 : 1;
    return a.year - b.year || a.country.name.localeCompare(b.country.name, 'he');
  }

  // Last year's page (for recent results) to the year after next; a page that doesn't exist yet is
  // skipped, but this year's must load.
  async function buildElections({ fetchText, now = new Date(), full = false, pastDays = PAST_DAYS } = {}) {
    const getJson = jsonGetter(fetchText);
    const year = now.getFullYear();
    const years = [year - 1, year, year + 1, year + 2];
    const pages = [];
    for (const y of years) {
      try {
        pages.push({ year: y, text: await calendarWikitext(y, getJson) });
      } catch (error) {
        if (y === year) throw error;
        pages.push({ year: y, error: String(error.message || error) });
      }
    }
    const current = pages.find(page => page.year === year);
    if (!current || !current.text) throw new Error(`Wikipedia's ${year} calendar didn't load`);
    const from = dayKey(new Date(now.getTime() - pastDays * DAY_MS));
    const byId = new Map();
    for (const page of pages) {
      if (!page.text) continue;
      for (const entry of parseCalendar(page.text, page.year)) {
        if (entry.start ? (entry.end || entry.start) < from : entry.year < year) continue;
        if (entry.cancelled) continue;
        if (!byId.has(entry.id) || entry.year === Number(entry.start && entry.start.slice(0, 4))) byId.set(entry.id, entry);
      }
    }
    const entries = [...byId.values()];
    await enrich(entries, getJson, { full });
    entries.sort(compareEntries);
    return {
      version: VERSION,
      generated: now.toISOString(),
      mode: full ? 'full' : 'quick',
      sources: pages.map(page => ({ year: page.year, url: calendarUrl(page.year), ok: Boolean(page.text), note: page.error || (page.text ? '' : 'no page yet') })),
      entries,
    };
  }

  // What a published copy must have to be used; problems for the data job to report.
  function validate(data, now = new Date()) {
    const problems = [];
    if (!data || data.version !== VERSION || !Array.isArray(data.entries)) return ['not this version of the elections data'];
    const entries = data.entries;
    const year = now.getFullYear();
    const thisYear = entries.filter(entry => entry.year === year).length;
    if (thisYear < 10) problems.push(`only ${thisYear} elections this year`);
    const today = dayKey(now);
    const coming = entries.filter(entry => entry.start && entry.start >= today).length;
    if (coming < 5) problems.push(`only ${coming} coming elections`);
    const placed = entries.filter(entry => entry.country && entry.country.qid).length;
    if (placed < entries.length * 0.9) problems.push(`only ${placed} of ${entries.length} elections have a known place`);
    const hebrew = entries.filter(entry => entry.country && /[\u0590-\u05FF]/.test(entry.country.name)).length;
    if (hebrew < entries.length * 0.85) problems.push(`only ${hebrew} of ${entries.length} places have a Hebrew name`);
    const dated = entries.filter(entry => entry.start);
    const broken = dated.filter(entry => !/^\d{4}-\d{2}-\d{2}$/.test(entry.start) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.end) || entry.end < entry.start);
    if (broken.length) problems.push(`${broken.length} elections with broken dates (${broken[0].id})`);
    const unknownKind = entries.filter(entry => entry.kinds.includes('other')).length;
    if (unknownKind > entries.length * 0.15) problems.push(`${unknownKind} of ${entries.length} elections of an unknown kind`);
    return problems;
  }

  const isFresh = (data, now = new Date()) => Boolean(data && data.generated) && now - new Date(data.generated) < FRESH_MS;

  /* ---------- News ---------- */

  function decodeXml(text) {
    return String(text || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function newsUrl(query, lang) {
    const where = lang === 'he' ? 'hl=he&gl=IL&ceid=IL:he' : 'hl=en-US&gl=US&ceid=US:en';
    return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${where}`;
  }

  // A Google News search's items: { title, link, source, sourceUrl, date }. Items from a blocked
  // site (by the link or by the site the item names) are left out.
  function parseNews(xml, isBlocked = () => false) {
    const items = [];
    for (const block of String(xml || '').match(/<item\b[\s\S]*?<\/item>/g) || []) {
      const tag = name => {
        const m = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(block);
        return m ? decodeXml(m[1]) : '';
      };
      const source = /<source\b[^>]*?url="([^"]*)"[^>]*>([\s\S]*?)<\/source>/.exec(block);
      const sourceName = source ? decodeXml(source[2]) : '';
      const sourceUrl = source ? decodeXml(source[1]) : '';
      let title = tag('title');
      if (sourceName && title.endsWith(` - ${sourceName}`)) title = title.slice(0, -(sourceName.length + 3)).trim();
      const link = tag('link');
      if (!title || !/^https:\/\//i.test(link) || isBlocked(link) || (sourceUrl && isBlocked(sourceUrl))) continue;
      const date = new Date(tag('pubDate'));
      items.push({ title, link, source: sourceName, sourceUrl, date: Number.isNaN(date.getTime()) ? null : date.toISOString() });
    }
    return items;
  }

  const SPORT = /כדורגל|כדורסל|נבחרת|מונדיאל|ליגת|הליגה|אליפות|טניס|אולימפי|שחקן|מאמן|\bfootball\b|\bsoccer\b|basketball|\bleague\b|world cup|olympic|tennis|\bcoach\b|\bsquad\b|euroleague|\bfifa\b|\buefa\b/i;

  // "Serbian" from "2026 Serbian presidential election" (or "December 2026 Slovenian referendum"):
  // the word headlines in English use.
  function demonym(entry) {
    const article = (entry.articles || [])[0];
    if (!article) return '';
    const m = new RegExp(`^(?:next |(?:(?:${MONTH_RE}) )?\\d{4}(?:[–-]\\d{2,4})? )?(.+?) (?:presidential|parliamentary|general|legislative|constitutional|local|municipal|regional|senate|federal|national|state|snap|independence|leadership|supreme|gubernatorial|assembly|referendum|election|elections)\\b`, 'i').exec(article.title);
    return m && !/^\d/.test(m[1]) && m[1].length < 30 ? m[1] : '';
  }

  // The words that show a headline is about this election's place, in Hebrew or English.
  function placeWords(entry, lang) {
    const country = entry.country || {};
    const aliases = ALIASES[country.qid] || [];
    if (lang === 'he') return unique([country.name, ...aliases.filter(word => /[\u0590-\u05FF]/.test(word))]);
    return unique([country.en, entry.countryText, demonym(entry), ...aliases.filter(word => !/[\u0590-\u05FF]/.test(word))]);
  }

  // Hebrew headlines write a geresh either way ("פיג'י", "פיג׳י").
  const hebrewKey = text => String(text || '').replace(/['׳`"״]/g, '');

  function mentions(title, words) {
    return words.some(word => {
      if (/[\u0590-\u05FF]/.test(word)) return hebrewKey(title).includes(hebrewKey(word));
      // English: a whole word, so "US" isn't found in "focus".
      return new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu').test(title);
    });
  }

  // A Google News search for one election (the last month), and how to tell its relevant items.
  function newsSearch(entry, lang) {
    const kinds = entry.kinds || [];
    const words = placeWords(entry, lang);
    const place = lang === 'he' ? words[0] : `"${words[0]}"`;
    const subject = lang === 'he'
      ? (kinds.includes('referendum') && !kinds.includes('president') && !kinds.includes('parliament') ? '"משאל עם"' : 'בחירות')
      : (kinds.includes('referendum') && !kinds.includes('president') && !kinds.includes('parliament') ? 'referendum' : 'election');
    const where = lang === 'he' ? 'hl=he&gl=IL&ceid=IL:he' : 'hl=en-US&gl=US&ceid=US:en';
    return { url: newsUrl(`${subject} ${place} when:30d`, lang), page: `https://news.google.com/search?q=${encodeURIComponent(`${subject} ${place}`)}&${where}`, words };
  }

  // One search for several elections' places (the news page): the last three weeks in Hebrew,
  // the last two in English. Google News reads "בחירות (א OR ב)", not a second set of brackets.
  function combinedNewsSearch(entries, lang) {
    const places = unique(entries.map(entry => placeWords(entry, lang)[0]));
    if (!places.length) return null;
    const list = places.map(place => (lang === 'he' || !/\s/.test(place) ? place : `"${place}"`)).join(' OR ');
    return lang === 'he' ? newsUrl(`בחירות (${list}) when:21d`, lang) : newsUrl(`(election OR referendum OR vote) (${list}) when:14d`, lang);
  }

  // Which election an item is about (the first whose place its headline names), or null; sport
  // headlines that only share a country's name are left out.
  function newsFor(item, entries, lang) {
    if (SPORT.test(item.title)) return null;
    return entries.find(entry => mentions(item.title, placeWords(entry, lang))) || null;
  }

  /* ---------- Articles ---------- */

  // An article's opening paragraphs as plain text (TextExtracts), from Hebrew or English Wikipedia.
  const summaryUrl = (title, lang) => `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=extracts&exintro=1&explaintext=1&redirects=1&origin=*&titles=${encodeURIComponent(title)}`;
  const articleUrl = (title, lang) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(title).replace(/ /g, '_'))}`;

  // Wikipedia's polls page for an election, when there is one ("Opinion polling for the 2027
  // French presidential election"); existsUrl asks English Wikipedia whether it exists.
  function pollingTitle(title) {
    if (!title) return '';
    const name = /^next\b/i.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title;
    return `Opinion polling for the ${name}`;
  }
  const existsUrl = titles => `${EN_API}?action=query&format=json&formatversion=2&redirects=1&origin=*&titles=${encodeURIComponent([].concat(titles).join('|'))}`;

  return {
    VERSION,
    DATA_URL,
    FRESH_MS,
    COUNTRIES,
    calendarTitle,
    calendarUrl,
    parseCalendar,
    dateSpans,
    kindsOf,
    officeHebrew,
    describe,
    buildElections,
    validate,
    isFresh,
    flagUrl,
    flagFallbackUrl,
    parseNews,
    newsSearch,
    combinedNewsSearch,
    newsFor,
    placeWords,
    summaryUrl,
    articleUrl,
    pollingTitle,
    existsUrl,
    dayKey,
  };
});
