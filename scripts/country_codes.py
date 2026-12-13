"""Explicit source-label normalization for coverage reports only; no geocoding."""
import unicodedata
import json

CODES=set("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW XK".split())
LABELS={
  "Albania": "AL",
  "Brazil": "BR",
  "Algeria": "DZ",
  "American Samoa": "AS",
  "Angola": "AO",
  "Anguilla": "AI",
  "Antigua and Barbuda": "AG",
  "Argentina": "AR",
  "Aruba": "AW",
  "Australia": "AU",
  "Azerbaijan": "AZ",
  "Bahamas": "BS",
  "Bahrain": "BH",
  "Bangladesh": "BD",
  "Barbados": "BB",
  "Belgium": "BE",
  "Belize": "BZ",
  "Benin": "BJ",
  "Bermuda": "BM",
  "Brunei": "BN",
  "Bulgaria": "BG",
  "Cambodia": "KH",
  "Cameroon": "CM",
  "Canada": "CA",
  "Cape Verde": "CV",
  "Cayman Islands": "KY",
  "Chile": "CL",
  "China": "CN",
  "Christmas Island": "CX",
  "Cocos (Keeling) Islands": "CC",
  "Colombia": "CO",
  "Comoros": "KM",
  "Cook Islands": "CK",
  "Costa Rica": "CR",
  "Croatia": "HR",
  "Cuba": "CU",
  "Curaçao": "CW",
  "Cyprus": "CY",
  "Côte d'Ivoire": "CI",
  "Denmark": "DK",
  "Djibouti": "DJ",
  "Dominica": "DM",
  "Dominican Republic": "DO",
  "Ecuador": "EC",
  "Egypt": "EG",
  "Equatorial Guinea": "GQ",
  "Estonia": "EE",
  "Faroe Islands": "FO",
  "Fiji": "FJ",
  "Finland": "FI",
  "France": "FR",
  "French Guiana": "GF",
  "French Polynesia": "PF",
  "Gabon": "GA",
  "Gambia": "GM",
  "Georgia": "GE",
  "Germany": "DE",
  "Ghana": "GH",
  "Gibraltar": "GI",
  "Greece": "GR",
  "Greenland": "GL",
  "Grenada": "GD",
  "Guadeloupe": "GP",
  "Guam": "GU",
  "Guatemala": "GT",
  "Guernsey": "GG",
  "Guinea": "GN",
  "Guinea-Bissau": "GW",
  "Guyana": "GY",
  "Haiti": "HT",
  "Honduras": "HN",
  "Iceland": "IS",
  "India": "IN",
  "Indonesia": "ID",
  "Iran": "IR",
  "Iraq": "IQ",
  "Ireland": "IE",
  "Isle of Man": "IM",
  "Israel": "IL",
  "Italy": "IT",
  "Jamaica": "JM",
  "Japan": "JP",
  "Jersey": "JE",
  "Jordan": "JO",
  "Kazakhstan": "KZ",
  "Kenya": "KE",
  "Kiribati": "KI",
  "Kuwait": "KW",
  "Latvia": "LV",
  "Lebanon": "LB",
  "Liberia": "LR",
  "Libya": "LY",
  "Lithuania": "LT",
  "Madagascar": "MG",
  "Malaysia": "MY",
  "Maldives": "MV",
  "Malta": "MT",
  "Marshall Islands": "MH",
  "Martinique": "MQ",
  "Mauritania": "MR",
  "Mauritius": "MU",
  "Mayotte": "YT",
  "Mexico": "MX",
  "Micronesia": "FM",
  "Monaco": "MC",
  "Montserrat": "MS",
  "Morocco": "MA",
  "Mozambique": "MZ",
  "Myanmar": "MM",
  "Namibia": "NA",
  "Nauru": "NR",
  "Netherlands": "NL",
  "New Caledonia": "NC",
  "New Zealand": "NZ",
  "Nicaragua": "NI",
  "Nigeria": "NG",
  "Niue": "NU",
  "Northern Mariana Islands": "MP",
  "Norway": "NO",
  "Oman": "OM",
  "Pakistan": "PK",
  "Palau": "PW",
  "Panama": "PA",
  "Papua New Guinea": "PG",
  "Peru": "PE",
  "Philippines": "PH",
  "Poland": "PL",
  "Portugal": "PT",
  "Qatar": "QA",
  "Romania": "RO",
  "Russia": "RU",
  "Réunion": "RE",
  "Saint Barthélemy": "BL",
  "Saint Kitts and Nevis": "KN",
  "Saint Lucia": "LC",
  "Saint Martin": "MF",
  "Saint Pierre and Miquelon": "PM",
  "Saint Vincent and the Grenadines": "VC",
  "Samoa": "WS",
  "Sao Tome and Principe": "ST",
  "Saudi Arabia": "SA",
  "Senegal": "SN",
  "Seychelles": "SC",
  "Sierra Leone": "SL",
  "Singapore": "SG",
  "Bonaire, Sint Eustatius and Saba": "BQ",
  "Sint Maarten": "SX",
  "Solomon Islands": "SB",
  "Somalia": "SO",
  "South Africa": "ZA",
  "South Korea": "KR",
  "Spain": "ES",
  "Sri Lanka": "LK",
  "Sudan": "SD",
  "Suriname": "SR",
  "Sweden": "SE",
  "Syria": "SY",
  "Taiwan": "TW",
  "Tanzania": "TZ",
  "Thailand": "TH",
  "Timor-Leste": "TL",
  "Togo": "TG",
  "Tokelau": "TK",
  "Tonga": "TO",
  "Trinidad and Tobago": "TT",
  "Tunisia": "TN",
  "Turkey": "TR",
  "Turks and Caicos Islands": "TC",
  "Tuvalu": "TV",
  "Uganda": "UG",
  "Ukraine": "UA",
  "United Arab Emirates": "AE",
  "United Kingdom": "GB",
  "United States": "US",
  "Uruguay": "UY",
  "Vanuatu": "VU",
  "Venezuela": "VE",
  "Vietnam": "VN",
  "Virgin Islands (U.K.)": "VG",
  "Virgin Islands (U.S.)": "VI",
  "Wallis and Futuna": "WF",
  "Yemen": "YE",
  "Botswana": "BW",
  "Burkina Faso": "BF",
  "Burundi": "BI",
  "Chad": "TD",
  "Democratic Republic of Congo": "CD",
  "Republic of the Congo": "CG",
  "Ethiopia": "ET",
  "Malawi": "MW",
  "Mali": "ML",
  "Niger": "NE",
  "Rwanda": "RW",
  "Zambia": "ZM",
  "Zimbabwe": "ZW",
  "British Indian Ocean Territory": "IO",
  "Saint Helena, Ascension and Tristan da Cunha": "SH",
  "Congo, Dem. Rep.": "CD",
  "Congo, Rep.": "CG",
  "DRC": "CD",
  "Ivory Coast": "CI",
  "Reunion": "RE",
  "Türkiye": "TR",
  "São Tomé and Príncipe": "ST",
  "Cabo Verde": "CV",
  "UK": "GB",
  "USA": "US",
  "Republic of Korea": "KR",
  "Czechia": "CZ",
  "Czech Republic": "CZ",
  "Switzerland": "CH",
  "Austria": "AT",
  "Bolivia": "BO",
  "Paraguay": "PY",
  "El Salvador": "SV",
  "Nepal": "NP",
  "Bhutan": "BT",
  "Afghanistan": "AF",
  "Armenia": "AM",
  "Uzbekistan": "UZ",
  "Kyrgyzstan": "KG",
  "Tajikistan": "TJ",
  "Turkmenistan": "TM",
  "Palestine": "PS",
  "Hong Kong": "HK",
  "Macao": "MO",
  "Slovakia": "SK",
  "Slovenia": "SI",
  "Serbia": "RS",
  "Montenegro": "ME",
  "Bosnia and Herzegovina": "BA",
  "North Macedonia": "MK",
  "Belarus": "BY",
  "Moldova": "MD",
  "Luxembourg": "LU",
  "Liechtenstein": "LI",
  "San Marino": "SM",
  "Andorra": "AD",
  "Vatican City": "VA",
  "Hungary": "HU",
  "Åland Islands": "AX",
  "Svalbard and Jan Mayen": "SJ",
  "Antarctica": "AQ",
  "South Sudan": "SS",
  "Eritrea": "ER",
  "Central African Republic": "CF",
  "Eswatini": "SZ",
  "Lesotho": "LS",
  "Western Sahara": "EH",
  "Falkland Islands": "FK",
  "Puerto Rico": "PR",
  "United States Minor Outlying Islands": "UM",
  "Pitcairn Islands": "PN",
  "South Georgia and the South Sandwich Islands": "GS",
  "French Southern Territories": "TF",
  "Heard Island and McDonald Islands": "HM",
  "Norfolk Island": "NF",
  "Bouvet Island": "BV",
  "North Korea": "KP",
  "Laos": "LA",
  "Mongolia": "MN"
}

def key(s):
    return unicodedata.normalize('NFKC',s).strip().casefold()

ALIASES={key(n):c for n,c in LABELS.items()}

def country_code(value):
    if not isinstance(value,str):return None
    v=value.strip()
    if v.upper() in CODES:return v.upper()
    return ALIASES.get(key(v))

def landing_country(name):
    # Provider labels are locality[, region], country/territory. Match the
    # longest exact suffix only; never infer from a city or a coordinate.
    if not isinstance(name,str):return None
    parts=name.split(',')
    for i in range(1,len(parts)):
        value=','.join(parts[i:]).strip()
        code=ALIASES.get(key(value))
        if code:return code
    return None

def values(raw):
    if isinstance(raw,list):return raw
    if not isinstance(raw,str) or not raw.strip():return []
    try:
        decoded=json.loads(raw)
        if isinstance(decoded,list):return decoded
    except ValueError:pass
    # Compound country labels contain commas, so try the whole label first.
    if country_code(raw):return [raw]
    return [v.strip() for v in raw.split(',') if v.strip()]

def normalized_country(kind,p):
    return country_code(p.get('country')) or (landing_country(p.get('name')) if kind=='landing' and not p.get('country') else None)

def landing_index(docs):
    return {str(f['properties']['id']):normalized_country('landing',f['properties'])
            for f in docs.get('landing',{}).get('features',[])}

def cable_country_evidence(p,index):
    reported={c for v in values(p.get('countries')) if (c:=country_code(v))}
    linked={c for v in values(p.get('landing_ids')) if (c:=index.get(str(v)))}
    return sorted(reported),sorted(linked)

def annotate_countries(docs):
    """Derived fields only; preserve source labels and explicit relationship IDs."""
    index=landing_index(docs)
    for kind,doc in docs.items():
        for f in doc['features']:
            p=f['properties']
            if kind=='cables':
                reported,linked=cable_country_evidence(p,index)
                p['reported_country_codes']=reported
                p['linked_landing_country_codes']=linked
                p['landing_country_codes']=sorted(set(reported)|set(linked))
            else:
                p['country_code']=normalized_country(kind,p)
    return docs
