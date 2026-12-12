import type { IssueCategory, InfoView } from '../types'

// What Dobri, the city's idea assistant, knows without the internet: ideas that would make
// Dobrich better, each with a step-by-step plan, and short guides to taking part in city life.
// Plain data in both languages, easy to extend: add an idea here and Dobri can talk about it.
//
// Keywords are word beginnings in either language ("дърв" finds "дървета"); they are compared
// with searchKey(), so Latin spellings of Bulgarian words match too.

export interface L {
  bg: string
  en: string
}

export interface LList {
  bg: string[]
  en: string[]
}

export type Cost = 'low' | 'mid' | 'high'

export interface Idea {
  id: string
  /** Report categories this idea answers, to connect it with the reports in the app */
  categories: IssueCategory[]
  /** Info view that shows the data behind the idea */
  view?: InfoView
  keywords: string[]
  title: L
  /** One sentence: what it is */
  pitch: L
  /** Why it suits Dobrich */
  why: L
  /** How to make it happen */
  steps: LList
  /** What one resident can do this month */
  resident: L
  cost: Cost
  time: L
}

export interface Guide {
  id: string
  keywords: string[]
  title: L
  intro: L
  steps: LList
  tip: L
}

export const IDEAS: Idea[] = [
  {
    id: 'green-corridors',
    categories: ['greenery'],
    view: 'places',
    keywords: ['дърв', 'зелен', 'парк', 'засад', 'сянк', 'горещ', 'жега', 'природ', 'озелен', 'tree', 'green', 'park', 'plant', 'shade', 'heat', 'nature'],
    title: { bg: 'Зелени коридори из целия град', en: 'Green corridors across the city' },
    pitch: {
      bg: 'Редици от дървета и храсти по големите улици, които свързват парк „Свети Георги“ с жилищните квартали.',
      en: 'Rows of trees and shrubs along the main streets, linking St George Park with the residential districts.',
    },
    why: {
      bg: 'Добрич е равнинен и ветровит, а летата в Добруджа са горещи. Дърветата дават сянка, спират вятъра и праха от полетата и правят пешеходния път до центъра приятен.',
      en: 'Dobrich is flat and windy, and Dobrudzha summers are hot. Trees give shade, block the wind and the dust from the fields, and make the walk to the centre pleasant.',
    },
    steps: {
      bg: [
        'Начертайте на картата 2–3 улици без дървета между парка и големите квартали (Дружба, Балик, Север).',
        'Съберете снимки и подписи от живущите и ги внесете в общината с молба за озеленителен проект.',
        'Помолете общинското звено по озеленяване да избере устойчиви местни видове (липа, клен, явор) и места без подземни кабели.',
        'Организирайте есенно засаждане с училища и доброволци — есента е най-добрият сезон.',
        'Осигурете поливане през първите 2 лета: „осинови дърво“ — всяко семейство или фирма се грижи за едно.',
      ],
      en: [
        'Mark on the map 2–3 treeless streets between the park and the big districts (Druzhba, Balik, Sever).',
        'Collect photos and signatures from residents and file them with the municipality, asking for a greening project.',
        'Ask the municipal greening unit to choose hardy local species (lime, maple, sycamore) and spots free of underground cables.',
        'Organise an autumn planting day with schools and volunteers: autumn is the best season.',
        'Plan watering for the first 2 summers: “adopt a tree”, one family or business per tree.',
      ],
    },
    resident: {
      bg: 'Отбележи в приложението сухи или изсечени дървета и пусни сигнал за зелените площи в твоя квартал.',
      en: 'Report dead or cut-down trees in the app, and flag neglected green spaces in your district.',
    },
    cost: 'mid',
    time: { bg: '1–2 сезона', en: '1–2 seasons' },
  },
  {
    id: 'pocket-parks',
    categories: ['greenery', 'playground'],
    keywords: ['между блок', 'междублок', 'двор', 'пейк', 'джобен', 'блок', 'кварта', 'pocket', 'bench', 'courtyard', 'block'],
    title: { bg: 'Джобни паркове между блоковете', en: 'Pocket parks between the blocks' },
    pitch: {
      bg: 'Малки зелени кътчета с пейки, сянка и цветя на празните площи между панелните блокове.',
      en: 'Small green corners with benches, shade and flowers on the empty land between the panel blocks.',
    },
    why: {
      bg: 'Кварталите като Дружба, Балик и Север имат много празни междублокови пространства. Малка намеса там се вижда от стотици прозорци всеки ден.',
      en: 'Districts like Druzhba, Balik and Sever have lots of empty space between the blocks. A small change there is seen from hundreds of windows every day.',
    },
    steps: {
      bg: [
        'Изберете едно занемарено място и попитайте съседите какво им липсва (пейки, сянка, място за игра).',
        'Проверете в общината чия е земята — повечето междублокови площи са общински.',
        'Направете проста скица и бюджет: пейки, кошчета, 3–5 дървета, цветна леха.',
        'Внесете предложението като инициатива на живущите; поискайте общината да осигури материалите.',
        'Направете го заедно в един уикенд и поставете табела „Тук се грижат съседите“.',
      ],
      en: [
        'Pick one neglected spot and ask the neighbours what they miss (benches, shade, a place to play).',
        'Check with the municipality who owns the land: most space between blocks is municipal.',
        'Draw a simple sketch and budget: benches, bins, 3–5 trees, a flower bed.',
        'Submit it as a residents’ initiative and ask the municipality to provide the materials.',
        'Build it together over one weekend and put up a sign: “Neighbours look after this place”.',
      ],
    },
    resident: {
      bg: 'Говори с входа си — входните съвети и етажната собственост са най-бързият начин да съберете хора.',
      en: 'Talk to your building: the residents’ association is the fastest way to gather people.',
    },
    cost: 'low',
    time: { bg: '2–4 месеца', en: '2–4 months' },
  },
  {
    id: 'cycling',
    categories: ['traffic', 'road'],
    keywords: ['колел', 'велосип', 'вело', 'байк', 'тротинет', 'алея', 'bike', 'bicycl', 'cycl', 'scooter', 'lane'],
    title: { bg: 'Свързана велосипедна мрежа', en: 'A connected cycling network' },
    pitch: {
      bg: 'Безопасни велоалеи, които свързват кварталите с центъра, училищата и промишлените зони.',
      en: 'Safe bike lanes that link the districts with the centre, the schools and the industrial zones.',
    },
    why: {
      bg: 'Добрич е почти напълно равен и разстоянията са кратки — до центъра се стига с колело за 10–15 минути от почти всеки квартал. Така хората пестят пари, а улиците стават по-тихи.',
      en: 'Dobrich is almost completely flat and distances are short: from nearly every district the centre is a 10–15 minute ride. People save money and the streets get quieter.',
    },
    steps: {
      bg: [
        'Направете кратко онлайн проучване: откъде и докъде хората биха карали, ако е безопасно.',
        'Предложете първа „гръбначна“ линия — напр. от Дружба през центъра до Север — с ясно отделена алея.',
        'Поставете стойки за колела пред училища, пазари и общински сгради (евтино и бързо).',
        'Поискайте от общината проектът да влезе в плана за устойчива градска мобилност и да кандидатства за европейско финансиране.',
        'Организирайте месечно „критично каране“ или ден без коли, за да покажете, че желание има.',
      ],
      en: [
        'Run a short online survey: where people would ride from and to, if it were safe.',
        'Propose a first “backbone” route, e.g. Druzhba – centre – Sever, with a clearly separated lane.',
        'Put bike racks at schools, markets and public buildings (cheap and quick).',
        'Ask the municipality to add the project to its sustainable urban mobility plan and apply for EU funding.',
        'Organise a monthly group ride or a car-free day to show that the demand is real.',
      ],
    },
    resident: {
      bg: 'Отбелязвай опасните кръстовища и дупките по пътя си със сигнал в приложението — това е доказателство за проекта.',
      en: 'Report dangerous crossings and potholes on your route in the app: that is evidence for the project.',
    },
    cost: 'high',
    time: { bg: '1–3 години', en: '1–3 years' },
  },
  {
    id: 'public-transport',
    categories: ['traffic'],
    view: 'places',
    keywords: ['автобус', 'спирк', 'транспорт', 'разписан', 'тролей', 'градск транс', 'bus', 'stop', 'transport', 'timetable', 'transit'],
    title: { bg: 'Удобен градски транспорт', en: 'Convenient public transport' },
    pitch: {
      bg: 'Разписания на всяка спирка, информация за автобусите на живо и спирки с навес и пейка.',
      en: 'Timetables at every stop, live bus information, and stops with a shelter and a bench.',
    },
    why: {
      bg: 'Много възрастни хора и ученици в Добрич нямат кола. Когато знаеш кога идва автобусът, чакането под вятъра и дъжда е много по-кратко.',
      en: 'Many older people and students in Dobrich have no car. When you know when the bus comes, waiting in the wind and rain is much shorter.',
    },
    steps: {
      bg: [
        'Обиколете спирките (в приложението са на изглед „Места“) и запишете кои нямат навес, пейка или разписание.',
        'Поискайте от общината и превозвачите разписанията да се публикуват като отворени данни.',
        'С отворените данни местни програмисти или ученици могат да направят безплатно приложение „Кога идва автобусът“.',
        'Предложете QR код на всяка спирка, който води към разписанието.',
        'Започнете с подмяна на навесите на най-натоварените спирки до болницата, пазара и училищата.',
      ],
      en: [
        'Walk the stops (they are in the “Places” view of the app) and note which lack a shelter, bench or timetable.',
        'Ask the municipality and operators to publish timetables as open data.',
        'With open data, local developers or students can build a free “When is my bus?” app.',
        'Suggest a QR code at every stop that opens its timetable.',
        'Start by renewing shelters at the busiest stops near the hospital, market and schools.',
      ],
    },
    resident: {
      bg: 'Снимай спирка без разписание или с счупен навес и пусни сигнал от категория „Знаци и светофари“ или „Друго“.',
      en: 'Photograph a stop with no timetable or a broken shelter and report it as “Signs and traffic lights” or “Other”.',
    },
    cost: 'mid',
    time: { bg: '6–12 месеца', en: '6–12 months' },
  },
  {
    id: 'smart-lighting',
    categories: ['streetlight'],
    keywords: ['освет', 'лампа', 'лампи', 'тъмн', 'нощ', 'led', 'светл', 'light', 'lamp', 'dark', 'night'],
    title: { bg: 'LED и умно улично осветление', en: 'LED and smart street lighting' },
    pitch: {
      bg: 'Подмяна на старите лампи с LED, които светят по-ярко там, където има хора, и сами съобщават за повреда.',
      en: 'Replacing old lamps with LEDs that brighten where people are and report their own faults.',
    },
    why: {
      bg: 'Тъмните улици и подлези са сред най-честите оплаквания. LED лампите харчат до 60 % по-малко ток, а спестеното може да плати подмяната за няколко години.',
      en: 'Dark streets and underpasses are among the most common complaints. LED lamps use up to 60% less power, and the savings can pay for the change within a few years.',
    },
    steps: {
      bg: [
        'Съберете сигналите за тъмни места от приложението (изглед „Сигнали“, категория „Улично осветление“).',
        'Поискайте от общината данни колко струва осветлението годишно — по Закона за достъп до обществена информация.',
        'Предложете пилотен проект: една улица или квартал с LED и датчици за движение.',
        'Измерете спестяването за 6 месеца и го покажете публично.',
        'Разширете проекта с договор, който се изплаща от спестената енергия (ЕСКО договор).',
      ],
      en: [
        'Gather the reports of dark spots from the app (“Issues” view, category “Street lighting”).',
        'Ask the municipality what lighting costs per year: a request under the Access to Public Information Act.',
        'Propose a pilot: one street or district with LEDs and motion sensors.',
        'Measure the savings for 6 months and publish them.',
        'Scale it up with a contract paid for by the saved energy (an ESCO contract).',
      ],
    },
    resident: {
      bg: 'Всяка изгоряла лампа, която видиш, е един сигнал в приложението — колкото повече, толкова по-ясна картина.',
      en: 'Every broken lamp you see is one report in the app: the more there are, the clearer the picture.',
    },
    cost: 'mid',
    time: { bg: '6–18 месеца', en: '6–18 months' },
  },
  {
    id: 'recycling',
    categories: ['trash'],
    keywords: ['боклук', 'отпадъ', 'смет', 'рецикл', 'разделн', 'компост', 'контейнер', 'кош', 'чисто', 'чистот', 'trash', 'waste', 'garbage', 'litter', 'recycl', 'compost', 'bin', 'clean'],
    title: { bg: 'Разделно събиране и компостиране', en: 'Recycling and composting' },
    pitch: {
      bg: 'Повече и по-добре поставени контейнери за разделно събиране, плюс компостери за зелените отпадъци.',
      en: 'More and better-placed recycling bins, plus composters for green waste.',
    },
    why: {
      bg: 'Добруджа е земеделски край — компостът от окосена трева и листа може да се върне в парковете и градините. По-малко смет на сметището значи и по-ниски такси за всички.',
      en: 'Dobrudzha is farming country: compost from grass and leaves can go back into parks and gardens. Less rubbish at the landfill also means lower fees for everyone.',
    },
    steps: {
      bg: [
        'Отбележете препълнените контейнери и нерегламентираните сметища със сигнали „Отпадъци“.',
        'Предложете на общината карта на контейнерите за разделно събиране с отворени данни.',
        'Започнете кампания в училищата: състезание между класовете кой събира повече хартия и пластмаса.',
        'Поискайте компостери за междублоковите градинки и за детските градини.',
        'Организирайте „ден на ремонта“ — хората носят счупени вещи и доброволци ги поправят вместо да се изхвърлят.',
      ],
      en: [
        'Mark overflowing bins and illegal dumps with “Waste” reports.',
        'Propose an open-data map of recycling bins to the municipality.',
        'Start a school campaign: a contest between classes to collect the most paper and plastic.',
        'Ask for composters for the gardens between blocks and for kindergartens.',
        'Hold a “repair café”: people bring broken things and volunteers fix them instead of throwing them away.',
      ],
    },
    resident: {
      bg: 'Организирай почистване с приятели — питай ме „Как да организирам почистване?“ и ще ти дам план.',
      en: 'Organise a clean-up with friends: ask me “How do I organise a clean-up?” and I’ll give you a plan.',
    },
    cost: 'low',
    time: { bg: '1–6 месеца', en: '1–6 months' },
  },
  {
    id: 'playgrounds',
    categories: ['playground'],
    view: 'places',
    keywords: ['площад', 'детск', 'деца', 'дете', 'люлк', 'пързал', 'игр', 'kid', 'child', 'playground', 'swing', 'play'],
    title: { bg: 'Безопасни и приобщаващи детски площадки', en: 'Safe and inclusive playgrounds' },
    pitch: {
      bg: 'Обновени площадки с мека настилка, сянка, пейки за родителите и уреди за деца с увреждания.',
      en: 'Renewed playgrounds with soft surfacing, shade, benches for parents and equipment for children with disabilities.',
    },
    why: {
      bg: 'Площадките са мястото, където семействата в квартала се срещат. Счупен уред или липса на сянка ги прави празни, а една добра площадка оживява целия квартал.',
      en: 'Playgrounds are where families in a district meet. A broken swing or no shade leaves them empty; one good playground brings a whole district to life.',
    },
    steps: {
      bg: [
        'Направете списък на площадките в квартала (изглед „Места“ → детски площадки) и оценете всяка: безопасност, сянка, чистота.',
        'Подайте сигнал за всеки счупен уред — опасните уреди трябва да се махнат веднага.',
        'Попитайте децата какво искат — рисунките им са чудесно приложение към предложението.',
        'Поискайте общината да включи поне един приобщаващ уред (люлка-гнездо, пясъчник на маса) при всяко обновяване.',
        'Създайте „приятели на площадката“ — родители, които я проверяват веднъж седмично.',
      ],
      en: [
        'List the playgrounds in the district (“Places” view → playgrounds) and rate each: safety, shade, cleanliness.',
        'Report every broken piece of equipment: dangerous equipment must be removed straight away.',
        'Ask the children what they want: their drawings make a great attachment to the proposal.',
        'Ask the municipality to add at least one inclusive item (nest swing, raised sand table) with every renewal.',
        'Start “friends of the playground”: parents who check it once a week.',
      ],
    },
    resident: {
      bg: 'Пусни сигнал „Детска площадка“ със снимка — счупените уреди са опасни и се ремонтират с предимство.',
      en: 'Send a “Playground” report with a photo: broken equipment is dangerous and gets priority.',
    },
    cost: 'mid',
    time: { bg: '3–9 месеца', en: '3–9 months' },
  },
  {
    id: 'accessible-city',
    categories: ['road', 'other'],
    view: 'accessibility',
    keywords: ['достъп', 'рамп', 'инвалид', 'колич', 'бордюр', 'тротоар', 'възраст', 'слеп', 'увреж', 'access', 'ramp', 'wheelchair', 'curb', 'kerb', 'sidewalk', 'pavement', 'elderly', 'disab', 'blind'],
    title: { bg: 'Достъпен град за всички', en: 'An accessible city for everyone' },
    pitch: {
      bg: 'Рампи, понижени бордюри, тактилни плочки и равни тротоари по пътищата до болници, аптеки и общински сгради.',
      en: 'Ramps, lowered kerbs, tactile paving and even pavements on the routes to hospitals, pharmacies and public buildings.',
    },
    why: {
      bg: 'Достъпният град помага не само на хората в инвалидна количка, а и на възрастните, майките с колички и всеки с куфар. За много места в Добрич още няма данни за достъпност.',
      en: 'An accessible city helps not only wheelchair users but also older people, parents with prams and anyone with a suitcase. Many places in Dobrich still have no accessibility data.',
    },
    steps: {
      bg: [
        'Отвори изгледа „Достъпност“: червените и сивите места нямат достъп или нямат данни.',
        'Направете „картографско шествие“ — група доброволци проверява местата и попълва корекции в приложението.',
        'Изберете един маршрут (напр. от автогарата до болницата) и опишете всяка пречка със снимка.',
        'Внесете доклада в общината и в комисията по социални въпроси на общинския съвет.',
        'Поискайте всеки нов ремонт на тротоар да включва понижени бордюри — това почти не оскъпява ремонта.',
      ],
      en: [
        'Open the “Accessibility” view: red and grey places have no access or no data.',
        'Hold a “mapping walk”: a group of volunteers checks places and adds corrections in the app.',
        'Choose one route (e.g. from the bus station to the hospital) and describe every obstacle with a photo.',
        'Submit the report to the municipality and to the city council’s social affairs committee.',
        'Ask that every pavement repair include lowered kerbs: it adds almost nothing to the cost.',
      ],
    },
    resident: {
      bg: 'Предложи корекция за достъпността на място, което познаваш — отнема минута в изгледа „Достъпност“.',
      en: 'Suggest an accessibility correction for a place you know: it takes a minute in the “Accessibility” view.',
    },
    cost: 'mid',
    time: { bg: 'постоянно, на етапи', en: 'ongoing, in stages' },
  },
  {
    id: 'safe-school-routes',
    categories: ['traffic', 'road'],
    keywords: ['училищ', 'ученик', 'пешеход', 'зебр', 'светофар', 'скорост', 'катастроф', 'кръстов', 'опасн', 'безопас', 'school', 'pupil', 'crossing', 'zebra', 'speed', 'traffic', 'safe', 'danger', 'junction'],
    title: { bg: 'Безопасен път до училище', en: 'Safe routes to school' },
    pitch: {
      bg: 'Ясни пешеходни пътеки, изнесени тротоари, ограничители на скоростта и „училищни улици“ без коли сутрин.',
      en: 'Clear crossings, kerb extensions, speed bumps and “school streets” closed to cars in the morning.',
    },
    why: {
      bg: 'Сутрешният трафик пред училищата е опасен и задушен. Когато децата могат да вървят сами, улиците стават по-спокойни и за всички останали.',
      en: 'Morning traffic in front of schools is dangerous and congested. When children can walk on their own, the streets get calmer for everyone else too.',
    },
    steps: {
      bg: [
        'С класа или родителския актив начертайте пътищата, по които децата идват, и отбележете опасните точки.',
        'Пуснете сигнал „Знаци и светофари“ за всяка избледняла зебра или липсващ знак.',
        'Поискайте от общината и КАТ пробна „училищна улица“ — затворена за коли 20 минути сутрин.',
        'Предложете изнесени тротоари и легнали полицаи на най-опасните кръстовища.',
        'Организирайте „пешобус“ — родители по ред водят група деца пеша по фиксиран маршрут.',
      ],
      en: [
        'With a class or the parents’ council, map the routes children take and mark the dangerous points.',
        'Send a “Signs and traffic lights” report for every faded zebra crossing or missing sign.',
        'Ask the municipality and traffic police for a trial “school street”, closed to cars for 20 minutes in the morning.',
        'Propose kerb extensions and speed bumps at the most dangerous junctions.',
        'Organise a “walking bus”: parents take turns walking a group of children along a fixed route.',
      ],
    },
    resident: {
      bg: 'Ако си родител, предложи „пешобуса“ на следващата родителска среща — не струва нищо.',
      en: 'If you are a parent, suggest the “walking bus” at the next parents’ meeting: it costs nothing.',
    },
    cost: 'low',
    time: { bg: '1–6 месеца', en: '1–6 months' },
  },
  {
    id: 'street-repairs',
    categories: ['road', 'water'],
    keywords: ['дупк', 'асфалт', 'улиц', 'път', 'ремонт', 'настил', 'изкоп', 'pothole', 'asphalt', 'road', 'street', 'repair', 'pavement', 'dig'],
    title: { bg: 'Умно планиране на ремонтите по улиците', en: 'Smarter planning of street repairs' },
    pitch: {
      bg: 'Публична карта на планираните ремонти и бързо запълване на дупките, преди да станат кратери.',
      en: 'A public map of planned works, and quick pothole filling before they become craters.',
    },
    why: {
      bg: 'Често една улица се асфалтира, а после се разкопава за ВиК или кабели. Координацията пести пари, а малката дупка, запълнена навреме, струва много по-малко от голямата.',
      en: 'A street often gets new asphalt and is then dug up again for water pipes or cables. Coordination saves money, and a small pothole filled in time costs far less than a big one.',
    },
    steps: {
      bg: [
        'Поискайте общината, ВиК и енергийните дружества да публикуват общ график на изкопите.',
        'Предложете правило: улица, асфалтирана наскоро, не се разкопава 3 години, освен при авария.',
        'Създайте „бърз екип за дупки“ с цел за ремонт до 7 дни от сигнала.',
        'Използвайте гласовете в приложението, за да подреждате ремонтите по нужда.',
        'Публикувайте всеки месец колко сигнала са решени и колко време е отнело.',
      ],
      en: [
        'Ask the municipality, the water company and energy companies to publish a shared schedule of digging.',
        'Propose a rule: a recently paved street is not dug up for 3 years, except in emergencies.',
        'Create a “pothole crew” with a target of fixing within 7 days of a report.',
        'Use the votes in the app to rank repairs by need.',
        'Publish every month how many reports were solved and how long it took.',
      ],
    },
    resident: {
      bg: 'Подкрепи съществуващ сигнал вместо да пускаш нов — повече гласове на едно място значат по-висок приоритет.',
      en: 'Support an existing report instead of filing a new one: more votes in one place mean a higher priority.',
    },
    cost: 'mid',
    time: { bg: '3–12 месеца', en: '3–12 months' },
  },
  {
    id: 'rainwater',
    categories: ['water'],
    keywords: ['вода', 'дъжд', 'наводн', 'шахт', 'локв', 'канал', 'вик', 'water', 'rain', 'flood', 'drain', 'manhole', 'puddle', 'sewer'],
    title: { bg: 'Дъждовни градини и чисти шахти', en: 'Rain gardens and clean drains' },
    pitch: {
      bg: 'Зелени вдлъбнатини, които поемат дъждовната вода, и редовно почистване на шахтите преди сезона на бурите.',
      en: 'Green dips that soak up rainwater, and regular cleaning of drains before the storm season.',
    },
    why: {
      bg: 'При силен дъжд някои улици се наводняват, защото шахтите са запушени с листа и пясък. Дъждовните градини задържат водата и поливат дърветата безплатно.',
      en: 'In heavy rain some streets flood because drains are blocked with leaves and sand. Rain gardens hold the water back and water the trees for free.',
    },
    steps: {
      bg: [
        'След силен дъжд снимайте местата с големи локви и ги отбележете с сигнал „ВиК и шахти“.',
        'Поискайте от общината график за почистване на шахтите — особено през есента, след падането на листата.',
        'Предложете пилотна дъждовна градина в парк или до училище.',
        'Включете учениците: „осинови шахта“ — клас, който я държи чиста от листа.',
        'Проверете дали отворени шахти без капак са сигнализирани — те са опасни и са спешни.',
      ],
      en: [
        'After heavy rain, photograph the spots with big puddles and mark them with a “Water and drains” report.',
        'Ask the municipality for a drain-cleaning schedule, especially in autumn after the leaves fall.',
        'Propose a pilot rain garden in a park or next to a school.',
        'Involve pupils: “adopt a drain”, a class that keeps it clear of leaves.',
        'Make sure open manholes without a cover are reported: they are dangerous and urgent.',
      ],
    },
    resident: {
      bg: 'Шахта без капак е спешен сигнал — пусни го веднага и обади се на ВиК при опасност.',
      en: 'A manhole without a cover is urgent: report it at once and call the water company if it is dangerous.',
    },
    cost: 'low',
    time: { bg: '1–6 месеца', en: '1–6 months' },
  },
  {
    id: 'solar-community',
    categories: ['streetlight', 'other'],
    keywords: ['енерги', 'соларн', 'слънч', 'панел', 'ток', 'отоплен', 'изолац', 'климат', 'energy', 'solar', 'panel', 'power', 'heating', 'insulat', 'climate'],
    title: { bg: 'Слънчеви панели и енергийни общности', en: 'Solar panels and energy communities' },
    pitch: {
      bg: 'Соларни панели на покривите на училища, детски градини и общински сгради, и енергийни общности на съседи.',
      en: 'Solar panels on the roofs of schools, kindergartens and public buildings, and energy communities of neighbours.',
    },
    why: {
      bg: 'Добруджа има много слънчеви дни, а сметките за ток тежат на общинския бюджет. Всеки спестен лев може да отиде за ремонти и площадки.',
      en: 'Dobrudzha has plenty of sunny days, and power bills weigh on the city budget. Every lev saved can go to repairs and playgrounds.',
    },
    steps: {
      bg: [
        'Поискайте от общината списък на сградите с най-високи сметки за ток.',
        'Предложете пилот върху един покрив на училище — с табло, което показва произведената енергия на учениците.',
        'Проверете актуалните европейски и национални програми за енергийна ефективност.',
        'Съберете съседи от един блок, които искат да саниране и обща соларна инсталация.',
        'Споделяйте резултатите — истинските числа убеждават следващите.',
      ],
      en: [
        'Ask the municipality for a list of the buildings with the highest power bills.',
        'Propose a pilot on one school roof, with a display that shows the pupils how much energy it makes.',
        'Check the current EU and national energy-efficiency programmes.',
        'Gather neighbours in one block who want insulation and a shared solar installation.',
        'Share the results: real numbers convince the next ones.',
      ],
    },
    resident: {
      bg: 'Питай управителя на входа дали блокът ви е кандидатствал за саниране.',
      en: 'Ask your building manager whether your block has applied for an insulation programme.',
    },
    cost: 'high',
    time: { bg: '1–2 години', en: '1–2 years' },
  },
  {
    id: 'youth-hub',
    categories: ['other'],
    keywords: ['младеж', 'млади', 'тийн', 'студент', 'програм', 'дигитал', 'компют', 'работ', 'хоб', 'youth', 'young', 'teen', 'student', 'coding', 'digital', 'hub', 'job'],
    title: { bg: 'Младежко пространство и дигитални умения', en: 'A youth space and digital skills' },
    pitch: {
      bg: 'Място, където младите се събират след училище: клубове по програмиране, роботика, музика и доброволчество.',
      en: 'A place where young people gather after school: clubs for coding, robotics, music and volunteering.',
    },
    why: {
      bg: 'Много млади хора напускат Добрич. Хакатони като Hack 9300 показват, че тук има таланти — нужно е място, където да растат и да намират работа в града.',
      en: 'Many young people leave Dobrich. Hackathons like Hack 9300 show there is talent here: it needs a place to grow and find work in the city.',
    },
    steps: {
      bg: [
        'Намерете неизползвано общинско помещение (стара зала, читалище, библиотека).',
        'Съберете 5–10 доброволци-ментори от местни фирми и университетски клубове.',
        'Започнете с една редовна вечер седмично — напр. клуб по програмиране в библиотеката.',
        'Кандидатствайте по „Еразъм+“ или Европейския корпус за солидарност за младежки проекти.',
        'Нека младите сами управляват програмата — така остават.',
      ],
      en: [
        'Find an unused municipal room (an old hall, a community centre, the library).',
        'Gather 5–10 volunteer mentors from local companies and student clubs.',
        'Start with one regular evening a week, e.g. a coding club at the library.',
        'Apply to Erasmus+ or the European Solidarity Corps for youth projects.',
        'Let young people run the programme themselves: that is how they stay.',
      ],
    },
    resident: {
      bg: 'Ако можеш нещо — програмиране, музика, ремонти — предложи да го покажеш веднъж месечно.',
      en: 'If you can do something (coding, music, repairs), offer to teach it once a month.',
    },
    cost: 'low',
    time: { bg: '3–6 месеца', en: '3–6 months' },
  },
  {
    id: 'culture-tourism',
    categories: ['other'],
    view: 'places',
    keywords: ['туриз', 'турист', 'култур', 'музе', 'истори', 'йовков', 'дора габе', 'стария добрич', 'фестив', 'събити', 'tourism', 'tourist', 'culture', 'museum', 'history', 'yovkov', 'festival', 'event', 'heritage'],
    title: { bg: 'Добрич като място за посещение', en: 'Dobrich as a place to visit' },
    pitch: {
      bg: 'Пешеходни маршрути с истории за Йордан Йовков, Дора Габе и Стария Добрич, с QR кодове и събития през цялата година.',
      en: 'Walking routes with stories about Yordan Yovkov, Dora Gabe and Old Dobrich, with QR codes and events all year round.',
    },
    why: {
      bg: 'Добрич е на път към морето и Балчик, а много туристи само минават. Хубава история и добре отбелязан маршрут могат да ги задържат за ден — и да донесат приходи на местния бизнес.',
      en: 'Dobrich is on the way to the sea and Balchik, and many tourists just pass through. A good story and a well-marked route can keep them for a day and bring income to local businesses.',
    },
    steps: {
      bg: [
        'Изберете 8–10 места в центъра (изглед „Места“ → култура) и напишете по кратка история за всяко.',
        'Поставете табели с QR код, който води към историята на български и английски.',
        'Свържете маршрута с кафенета и местни производители — дайте им причина да участват.',
        'Предложете на общината общ календар на събитията и споделете го с хотелите по морето.',
        'Помолете учениците да запишат аудио разказите — проект с историята и литературата.',
      ],
      en: [
        'Choose 8–10 spots in the centre (“Places” view → culture) and write a short story for each.',
        'Put up signs with a QR code that opens the story in Bulgarian and English.',
        'Link the route with cafés and local producers: give them a reason to join.',
        'Propose a shared events calendar to the municipality and share it with the seaside hotels.',
        'Ask pupils to record the audio stories: a project for history and literature classes.',
      ],
    },
    resident: {
      bg: 'Разкажи на гостите си за любимото си място в града — и го снимай за общия маршрут.',
      en: 'Tell your guests about your favourite spot in the city, and photograph it for the shared route.',
    },
    cost: 'low',
    time: { bg: '3–6 месеца', en: '3–6 months' },
  },
  {
    id: 'local-market',
    categories: ['other'],
    keywords: ['пазар', 'произвед', 'бизнес', 'фирм', 'икономи', 'заплат', 'земедел', 'храна', 'market', 'producer', 'business', 'economy', 'farm', 'food', 'local'],
    title: { bg: 'Пазар на местните производители', en: 'A market for local producers' },
    pitch: {
      bg: 'Редовен уикенд пазар за добруджански храни и занаяти, с подкрепа за малкия бизнес.',
      en: 'A regular weekend market for Dobrudzha food and crafts, with support for small businesses.',
    },
    why: {
      bg: 'Добруджа е житницата на България. Когато хората купуват директно от производителите, парите остават в региона, а градът получава оживен център в събота.',
      en: 'Dobrudzha is Bulgaria’s breadbasket. When people buy straight from the producers, the money stays in the region and the city gets a lively centre on Saturdays.',
    },
    steps: {
      bg: [
        'Съберете 10–15 местни производители, готови да участват.',
        'Поискайте от общината безплатно място в центъра за пробен сезон.',
        'Добавете малка сцена за музика и дейности за деца — пазарът става събитие.',
        'Направете обща страница в социалните мрежи и карта на производителите.',
        'След сезона измерете посещаемостта и предложете пазарът да стане постоянен.',
      ],
      en: [
        'Gather 10–15 local producers ready to take part.',
        'Ask the municipality for a free spot in the centre for a trial season.',
        'Add a small stage for music and activities for children: the market becomes an event.',
        'Set up a shared social-media page and a map of the producers.',
        'After the season, count the visitors and propose making the market permanent.',
      ],
    },
    resident: {
      bg: 'Купувай местно и разкажи на производителя, когото познаваш, за идеята.',
      en: 'Buy local, and tell a producer you know about the idea.',
    },
    cost: 'low',
    time: { bg: '2–4 месеца', en: '2–4 months' },
  },
  {
    id: 'participatory-budget',
    categories: ['other'],
    keywords: ['бюджет', 'гражданск', 'гласув', 'участи', 'демокр', 'решени', 'прозрач', 'budget', 'particip', 'vote', 'democra', 'transparen', 'decide'],
    title: { bg: 'Граждански бюджет', en: 'A participatory budget' },
    pitch: {
      bg: 'Малка част от общинския бюджет, за която жителите сами предлагат и гласуват проекти.',
      en: 'A small part of the city budget for which residents propose and vote on projects themselves.',
    },
    why: {
      bg: 'Хората знаят най-добре какво липсва в квартала им. Други български и европейски градове вече го правят — и доверието в общината расте, когато резултатите се виждат.',
      en: 'People know best what their district lacks. Other Bulgarian and European cities already do it, and trust in the city grows when the results are visible.',
    },
    steps: {
      bg: [
        'Съберете примери от градове с граждански бюджет и как работят правилата им.',
        'Предложете на общинския съвет пилот с малка сума и ясни правила: кой предлага, кой гласува, как се изпълнява.',
        'Използвайте платформа като това приложение — предложенията вече имат място на картата и гласове.',
        'Обявете победителите публично и показвайте напредъка на всеки проект.',
        'След първата година оценете какво е работило и увеличете сумата.',
      ],
      en: [
        'Collect examples of cities with participatory budgets and how their rules work.',
        'Propose a pilot to the city council with a small amount and clear rules: who proposes, who votes, how it is delivered.',
        'Use a platform like this app: proposals already have a place on the map and votes.',
        'Announce the winners publicly and show the progress of each project.',
        'After the first year, review what worked and raise the amount.',
      ],
    },
    resident: {
      bg: 'Ела на общественото обсъждане на бюджета — то е открито за всички и мненията се записват.',
      en: 'Come to the public consultation on the city budget: it is open to everyone and opinions are recorded.',
    },
    cost: 'mid',
    time: { bg: '1 година', en: '1 year' },
  },
]

export const GUIDES: Guide[] = [
  {
    id: 'report',
    keywords: ['сигнал', 'съобщ', 'подам', 'подаван', 'оплак', 'report', 'complain', 'file a'],
    title: { bg: 'Как да подадеш сигнал, който да бъде решен', en: 'How to file a report that gets solved' },
    intro: {
      bg: 'Добрият сигнал е точен, видим и подкрепен. Ето как:',
      en: 'A good report is precise, visible and supported. Here is how:',
    },
    steps: {
      bg: [
        'Натисни **Сигнал** (или клавиш N) и избери място: ориентир наблизо, местоположението ти или точка на картата.',
        'Избери вярната категория — тя казва на общината кой екип да изпрати.',
        'Добави снимка и кратко описание: какво, откога, колко е опасно.',
        'Ако приложението ти покаже подобен сигнал наблизо — подкрепи него, вместо да пускаш нов.',
        'Сподели линка към сигнала със съседите — всеки глас вдига приоритета.',
        'За спешни опасности (паднал стълб, шахта без капак) звънни и на 112 или на дежурния в общината.',
      ],
      en: [
        'Press **Report** (or the N key) and choose a place: a nearby landmark, your location or a point on the map.',
        'Choose the right category: it tells the municipality which crew to send.',
        'Add a photo and a short description: what, since when, how dangerous.',
        'If the app shows a similar report nearby, support that one instead of filing a new one.',
        'Share the report link with your neighbours: every vote raises the priority.',
        'For urgent dangers (a fallen pole, an open manhole) also call 112 or the municipality’s duty officer.',
      ],
    },
    tip: {
      bg: 'Общината не вижда сигналите в това приложение. Отвори сигнала и натисни **Изпрати на Община Добрич**: получаваш готов текст за официалния портал signals.dobrich.bg или за имейл, а после можеш да запишеш входящия номер и да напомниш след месец.',
      en: 'The municipality can’t see reports in this app. Open a report and press **Send to the Municipality of Dobrich**: you get a ready text for the official portal signals.dobrich.bg or for email, then you can note the reference number and send a reminder after a month.',
    },
  },
  {
    id: 'proposal',
    keywords: ['предлож', 'внес', 'общин', 'кмет', 'съвет', 'съветни', 'петици', 'подпис', 'propos', 'submit', 'municipal', 'council', 'petition', 'signature', 'city hall'],
    title: { bg: 'Как да внесеш идея в общината', en: 'How to take an idea to the municipality' },
    intro: {
      bg: 'Идеята има най-голям шанс, когато е кратка, конкретна и подкрепена от хора. Стъпките:',
      en: 'An idea has the best chance when it is short, specific and backed by people. The steps:',
    },
    steps: {
      bg: [
        'Напиши идеята на една страница: проблем, решение, място, кой печели, приблизителна цена, срок.',
        'Приложи доказателства: снимки, сигнали от това приложение, брой гласове, карта.',
        'Събери подписи от живущите — дори 50 подписа показват, че идеята не е само твоя.',
        'Внеси я с писмо в деловодството на общината и поискай входящ номер (по закон предложенията се разглеждат до 2 месеца).',
        'Изпрати копие на общинските съветници от твоя квартал и на постоянната комисия по темата.',
        'Сесиите на общинския съвет са публични — можеш да присъстваш и да говориш в точката за граждани.',
        'Ако нямаш отговор, поискай информация по Закона за достъп до обществена информация (срок: 14 дни).',
      ],
      en: [
        'Write the idea on one page: problem, solution, location, who benefits, rough cost, timeline.',
        'Attach evidence: photos, reports from this app, the number of votes, a map.',
        'Collect residents’ signatures: even 50 show that the idea is not just yours.',
        'File it with a letter at the municipality’s reception desk and ask for a reference number (by law proposals are handled within 2 months).',
        'Send a copy to the city councillors from your district and to the standing committee on the topic.',
        'City council sessions are public: you can attend and speak when citizens are given the floor.',
        'If no answer comes, request information under the Access to Public Information Act (deadline: 14 days).',
      ],
    },
    tip: {
      bg: 'Кажи ми „Напиши писмо“ и ще ти дам готов шаблон за идеята, за която говорим.',
      en: 'Say “Write a letter” and I’ll give you a ready template for the idea we are discussing.',
    },
  },
  {
    id: 'cleanup',
    keywords: ['почист', 'акци', 'добровол', 'събер хора', 'организ', 'cleanup', 'clean up', 'clean-up', 'volunteer', 'organi'],
    title: { bg: 'Как да организираш доброволческа акция', en: 'How to organise a volunteer action' },
    intro: {
      bg: 'Почистване, засаждане или боядисване на пейки — планът е почти един и същ:',
      en: 'A clean-up, a planting day or painting benches: the plan is almost the same:',
    },
    steps: {
      bg: [
        'Избери място и дата (събота сутрин работи най-добре) и провери времето.',
        'Уведоми общината писмено поне 1–2 седмици по-рано: искай чували, ръкавици и извозване на събраното.',
        'Направи събитие в социалните мрежи и покани училищата, читалищата и местните фирми.',
        'В деня: кратко обяснение за безопасност, групи по 4–5 души, вода и аптечка.',
        'Снимай „преди и след“ и сподели резултата — следващия път ще дойдат повече хора.',
        'Пусни сигнал в приложението за това, което не можете да оправите сами (счупени уреди, незаконно сметище).',
      ],
      en: [
        'Choose a place and a date (Saturday morning works best) and check the weather.',
        'Notify the municipality in writing 1–2 weeks ahead: ask for bags, gloves and collection of what you gather.',
        'Create a social-media event and invite schools, community centres and local businesses.',
        'On the day: a short safety briefing, groups of 4–5, water and a first-aid kit.',
        'Take “before and after” photos and share the result: more people will come next time.',
        'Report in the app whatever you can’t fix yourselves (broken equipment, an illegal dump).',
      ],
    },
    tip: {
      bg: 'Националната кампания „Да изчистим България“ и пролетните почиствания са добър повод да се включите с много хора.',
      en: 'The national “Let’s Clean Bulgaria” campaign and spring clean-ups are a good moment to join in with many people.',
    },
  },
  {
    id: 'funding',
    keywords: ['пари', 'финанс', 'грант', 'спонсор', 'дарени', 'европ', 'фонд', 'програма', 'money', 'fund', 'grant', 'sponsor', 'donat', 'europe', 'eu '],
    title: { bg: 'Откъде да намериш пари за идея', en: 'Where to find money for an idea' },
    intro: {
      bg: 'Не всяка идея чака общинския бюджет. Възможни източници:',
      en: 'Not every idea has to wait for the city budget. Possible sources:',
    },
    steps: {
      bg: [
        '**Общинският бюджет** — внеси идеята преди общественото обсъждане на бюджета (обикновено в началото на годината).',
        '**ПУДООС** — програмата „Обичам природата – и аз участвам“ дава средства на училища и детски градини за зелени проекти.',
        '**Европейски програми** — за големи проекти общината кандидатства по програми като „Развитие на регионите“; за младежки проекти има „Еразъм+“ и Европейския корпус за солидарност.',
        '**Местни фирми** — малки суми, материали или работна ръка срещу табела „С подкрепата на…“.',
        '**Дарителска кампания** — с ясна цел и отчет за всеки лев.',
        '**Фондации** — някои български фондации финансират граждански и екологични инициативи всяка година.',
      ],
      en: [
        '**The city budget**: submit the idea before the public consultation on the budget (usually early in the year).',
        '**Enterprise for Management of Environmental Protection Activities (PUDOOS)**: its “I love nature – and I take part” programme funds green projects at schools and kindergartens.',
        '**EU programmes**: for big projects the municipality applies to programmes such as “Development of the Regions”; for youth projects there are Erasmus+ and the European Solidarity Corps.',
        '**Local businesses**: small sums, materials or labour in return for a “Supported by…” sign.',
        '**A fundraising campaign**: with a clear goal and an account of every lev.',
        '**Foundations**: some Bulgarian foundations fund civic and environmental initiatives every year.',
      ],
    },
    tip: {
      bg: 'Сроковете и условията на програмите се сменят — провери актуалните покани на сайтовете им, преди да планираш.',
      en: 'Programme deadlines and rules change: check their current calls on their websites before you plan.',
    },
  },
  {
    id: 'group',
    keywords: ['сдружени', 'неправит', 'нпо', 'инициатив', 'група', 'гражданск сдр', 'ngo', 'association', 'initiative', 'group', 'non-profit', 'nonprofit'],
    title: { bg: 'Как да създадеш инициативна група', en: 'How to start a civic group' },
    intro: {
      bg: 'Много промени започват с няколко съседи. От неформална група до сдружение:',
      en: 'Many changes start with a few neighbours. From an informal group to an association:',
    },
    steps: {
      bg: [
        'Започни неформално: група в чата, ясна цел („обновяваме площадката на ул. …“) и среща веднъж месечно.',
        'Разпределете роли: кой пише писмата, кой води социалните мрежи, кой говори с общината.',
        'Свършете нещо малко и видимо в първия месец — то привлича нови хора.',
        'Когато ви трябват пари или договори, регистрирайте сдружение с нестопанска цел в Търговския регистър и регистъра на ЮЛНЦ.',
        'Направете партньорства с училища, читалища и бизнеса.',
      ],
      en: [
        'Start informally: a group chat, a clear goal (“we renew the playground on … street”) and a meeting once a month.',
        'Share roles: who writes the letters, who runs social media, who talks to the municipality.',
        'Do something small and visible in the first month: it draws new people.',
        'When you need money or contracts, register a non-profit association in the Commercial Register and Register of Non-Profit Legal Entities.',
        'Partner with schools, community centres and businesses.',
      ],
    },
    tip: {
      bg: 'Според Закона за прякото участие на гражданите жителите могат да внесат и гражданска инициатива до общинския съвет.',
      en: 'Under the Direct Citizen Participation Act, residents can also bring a civic initiative to the city council.',
    },
  },
]

/** Which idea answers each kind of report best. */
export const CATEGORY_IDEA: Record<IssueCategory, string> = {
  streetlight: 'smart-lighting',
  road: 'street-repairs',
  trash: 'recycling',
  greenery: 'green-corridors',
  playground: 'playgrounds',
  water: 'rainwater',
  traffic: 'safe-school-routes',
  other: 'participatory-budget',
}

export const COST_LABEL: Record<Cost, L> = {
  low: { bg: 'ниска', en: 'low' },
  mid: { bg: 'средна', en: 'medium' },
  high: { bg: 'висока (нужни са външни средства)', en: 'high (needs outside funding)' },
}

/** Short background that both the offline brain and Claude use. */
export const CITY_FACTS: L = {
  bg: 'Добрич е областен град в Североизточна България, център на Добруджа — равнинен, ветровит земеделски край. Град на писателя Йордан Йовков и поетесата Дора Габе. Има голям парк „Свети Георги“ и етнографски комплекс „Стария Добрич“. Намира се на около 35 км от Балчик и морето. Кварталите в приложението: Център, Север, Иглика, Запад, Строител и Изгрев, Балик, Дружба, Добротица.',
  en: 'Dobrich is a regional city in north-east Bulgaria, the centre of Dobrudzha: flat, windy farming country. It is the city of the writer Yordan Yovkov and the poet Dora Gabe. It has the large St George Park and the Old Dobrich ethnographic complex, and lies about 35 km from Balchik and the sea. Districts in the app: Centre, Sever, Iglika, Zapad, Stroitel and Izgrev, Balik, Druzhba, Dobrotitsa.',
}
