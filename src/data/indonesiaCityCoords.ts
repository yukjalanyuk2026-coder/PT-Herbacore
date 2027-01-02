// Real lat/lng lookup for Indonesian cities & regencies projected directly into
// the exact coordinate space of src/data/indonesiaMapData.ts (1000 x 370).
// Calibrated from the 7 reference CITY_PINS (error < 0.7 px across archipelago).

export const LNG_MIN = 93.839254;
export const LNG_SCALE = 20.670623;
export const LAT_MAX = 7.374694;
export const LAT_SCALE = 18.732666;

export function projectLatLng(lat: number, lng: number): { x: number; y: number } {
  return {
    x: Number(((lng - LNG_MIN) * LNG_SCALE).toFixed(2)),
    y: Number(((LAT_MAX - lat) * LAT_SCALE).toFixed(2)),
  };
}

// Key: normalized uppercase city/regency name (no KOTA / KAB. prefix)
// Value: [latitude, longitude]
const CITY_LAT_LNG: Record<string, [number, number]> = {
  // === JAWA TIMUR (38 kab/kota) ===
  SURABAYA: [-7.2575, 112.7521],
  SIDOARJO: [-7.4478, 112.7183],
  GRESIK: [-7.1566, 112.6555],
  LAMONGAN: [-7.1167, 112.4167],
  TUBAN: [-6.8976, 112.0649],
  BOJONEGORO: [-7.1502, 111.8817],
  JOMBANG: [-7.5468, 112.2331],
  MOJOKERTO: [-7.4722, 112.4336],
  NGANJUK: [-7.6051, 111.9035],
  MADIUN: [-7.6298, 111.5239],
  MAGETAN: [-7.6486, 111.3375],
  NGAWI: [-7.404, 111.446],
  PONOROGO: [-7.8686, 111.462],
  PACITAN: [-8.1947, 111.1066],
  KEDIRI: [-7.848, 112.0178],
  BLITAR: [-8.0955, 112.1609],
  TULUNGAGUNG: [-8.0657, 111.9025],
  TRENGGALEK: [-8.05, 111.7167],
  MALANG: [-7.9666, 112.6326],
  BATU: [-7.8712, 112.5269],
  PASURUAN: [-7.6453, 112.9075],
  PROBOLINGGO: [-7.7543, 113.2159],
  LUMAJANG: [-8.1335, 113.2248],
  JEMBER: [-8.1845, 113.6681],
  BONDOWOSO: [-7.9135, 113.8214],
  SITUBONDO: [-7.7063, 114.0095],
  BANYUWANGI: [-8.2192, 114.3691],
  BANGKALAN: [-7.0455, 112.7351],
  SAMPANG: [-7.1872, 113.2394],
  PAMEKASAN: [-7.1568, 113.4746],
  SUMENEP: [-7.0083, 113.8606],
  MADURA: [-7.08, 113.38],

  // === JAWA TENGAH (35 kab/kota) ===
  SEMARANG: [-6.9667, 110.4167],
  SALATIGA: [-7.3305, 110.5084],
  KENDAL: [-6.9255, 110.2036],
  DEMAK: [-6.8907, 110.6396],
  GROBOGAN: [-7.0833, 110.9167],
  PURWODADI: [-7.0868, 110.9158],
  KUDUS: [-6.8048, 110.8405],
  JEPARA: [-6.5888, 110.6684],
  PATI: [-6.7559, 111.038],
  REMBANG: [-6.7086, 111.3414],
  BLORA: [-6.9698, 111.4186],
  SOLO: [-7.5755, 110.8243],
  SURAKARTA: [-7.5755, 110.8243],
  SUKOHARJO: [-7.6836, 110.8414],
  KLATEN: [-7.7058, 110.6064],
  BOYOLALI: [-7.5333, 110.6],
  SRAGEN: [-7.427, 111.0189],
  KARANGANYAR: [-7.5961, 110.9504],
  WONOGIRI: [-7.8139, 110.9234],
  MAGELANG: [-7.4797, 110.2177],
  TEMANGGUNG: [-7.3183, 110.1753],
  WONOSOBO: [-7.3632, 109.9001],
  PURWOREJO: [-7.7167, 110.0],
  KEBUMEN: [-7.6696, 109.6519],
  BANJARNEGARA: [-7.3996, 109.6961],
  PURBALINGGA: [-7.3881, 109.3639],
  BANYUMAS: [-7.515, 109.2939],
  PURWOKERTO: [-7.4243, 109.2396],
  CILACAP: [-7.7188, 109.0154],
  BREBES: [-6.8705, 109.0424],
  TEGAL: [-6.8694, 109.1402],
  PEMALANG: [-6.8906, 109.3808],
  PEKALONGAN: [-6.8898, 109.6746],
  BATANG: [-6.9081, 109.7306],

  // === DI YOGYAKARTA ===
  YOGYAKARTA: [-7.7956, 110.3695],
  SLEMAN: [-7.7167, 110.35],
  BANTUL: [-7.8881, 110.3289],
  KULONPROGO: [-7.8266, 110.1642],
  'KULON PROGO': [-7.8266, 110.1642],
  GUNUNGKIDUL: [-7.9667, 110.6],
  'GUNUNG KIDUL': [-7.9667, 110.6],
  WONOSARI: [-7.9647, 110.6025],

  // === DKI JAKARTA, BANTEN, JAWA BARAT ===
  JAKARTA: [-6.2088, 106.8456],
  'JAKARTA PUSAT': [-6.1865, 106.8341],
  'JAKARTA BARAT': [-6.1674, 106.7637],
  'JAKARTA TIMUR': [-6.225, 106.9004],
  'JAKARTA SELATAN': [-6.2615, 106.8106],
  'JAKARTA UTARA': [-6.1384, 106.864],
  BOGOR: [-6.5971, 106.806],
  DEPOK: [-6.4025, 106.7942],
  TANGERANG: [-6.1783, 106.6319],
  'TANGERANG SELATAN': [-6.2886, 106.7179],
  SERANG: [-6.1104, 106.164],
  CILEGON: [-6.0025, 106.0111],
  PANDEGLANG: [-6.3084, 106.1066],
  LEBAK: [-6.5644, 106.2522],
  BEKASI: [-6.2383, 106.9756],
  KARAWANG: [-6.3227, 107.3376],
  PURWAKARTA: [-6.5569, 107.4435],
  SUBANG: [-6.5716, 107.7587],
  BANDUNG: [-6.9175, 107.6191],
  CIMAHI: [-6.8841, 107.5413],
  SUMEDANG: [-6.8586, 107.92],
  GARUT: [-7.2169, 107.9087],
  TASIKMALAYA: [-7.3274, 108.2207],
  CIAMIS: [-7.3272, 108.3514],
  BANJAR: [-7.3746, 108.5326],
  PANGANDARAN: [-7.6844, 108.654],
  SUKABUMI: [-6.9277, 106.93],
  CIANJUR: [-6.8168, 107.1425],
  CIREBON: [-6.732, 108.5523],
  INDRAMAYU: [-6.3276, 108.3249],
  MAJALENGKA: [-6.8364, 108.2279],
  KUNINGAN: [-6.9759, 108.483],

  // === BALI ===
  DENPASAR: [-8.6705, 115.2126],
  BADUNG: [-8.5819, 115.1771],
  GIANYAR: [-8.5449, 115.3254],
  TABANAN: [-8.5413, 115.1252],
  BULELENG: [-8.112, 115.0882],
  SINGARAJA: [-8.112, 115.0882],
  KARANGASEM: [-8.4482, 115.6126],
  KLUNGKUNG: [-8.5366, 115.4024],
  BANGLI: [-8.4543, 115.3549],
  JEMBRANA: [-8.3601, 114.6409],

  // === NTB ===
  MATARAM: [-8.5833, 116.1167],
  'LOMBOK BARAT': [-8.6989, 116.119],
  'LOMBOK TENGAH': [-8.7042, 116.2764],
  'LOMBOK TIMUR': [-8.613, 116.5359],
  'LOMBOK UTARA': [-8.3526, 116.1538],
  SUMBAWA: [-8.4932, 117.4202],
  'SUMBAWA BARAT': [-8.7652, 116.8545],
  DOMPU: [-8.5358, 118.4622],
  BIMA: [-8.4601, 118.7267],

  // === NTT ===
  KUPANG: [-10.1772, 123.607],
  ENDE: [-8.8432, 121.6623],
  MAUMERE: [-8.6199, 122.2116],
  SIKKA: [-8.6345, 122.2194],
  LABUANBAJO: [-8.4964, 119.8877],
  MANGGARAI: [-8.6119, 120.4644],
  SUMBA: [-9.65, 119.9],
  WAINGAPU: [-9.6567, 120.2641],
  ATAMBUA: [-9.1061, 124.8925],

  // === SULAWESI SELATAN ===
  MAKASSAR: [-5.1477, 119.4327],
  GOWA: [-5.2038, 119.4573],
  TAKALAR: [-5.4143, 119.4408],
  JENEPONTO: [-5.6763, 119.7361],
  BANTAENG: [-5.5484, 119.9547],
  BULUKUMBA: [-5.5562, 120.1945],
  SINJAI: [-5.1259, 120.2528],
  MAROS: [-5.0061, 119.5746],
  PANGKEP: [-4.8384, 119.553],
  BARRU: [-4.4095, 119.622],
  PAREPARE: [-4.0135, 119.6255],
  'PARE-PARE': [-4.0135, 119.6255],
  'PARE PARE': [-4.0135, 119.6255],
  PINRANG: [-3.788, 119.65],
  SIDRAP: [-3.9228, 119.7945],
  'SIDENRENG RAPPANG': [-3.9228, 119.7945],
  ENREKANG: [-3.563, 119.7717],
  'TANA TORAJA': [-3.0815, 119.8548],
  'TORAJA UTARA': [-2.9718, 119.9032],
  BONE: [-4.5386, 120.3279],
  WATAMPONE: [-4.5386, 120.3279],
  SOPPENG: [-4.3458, 119.8832],
  WAJO: [-4.1292, 120.032],
  SENGKANG: [-4.1292, 120.032],
  LUWU: [-3.3794, 120.3547],
  'LUWU UTARA': [-2.5567, 120.3247],
  'LUWU TIMUR': [-2.5522, 121.1489],
  PALOPO: [-2.9925, 120.1969],
  SELAYAR: [-6.1204, 120.4596],

  // === SULAWESI BARAT ===
  MAMUJU: [-2.677, 118.8866],
  'MAMUJU TENGAH': [-2.0674, 119.3037],
  POLEWALI: [-3.4317, 119.3435],
  'POLEWALI MANDAR': [-3.4317, 119.3435],
  MAJENE: [-3.5403, 118.9707],
  MAMASA: [-2.9377, 119.3732],
  PASANGKAYU: [-1.1782, 119.3652],

  // === SULAWESI TENGGARA ===
  KENDARI: [-3.9985, 122.5129],
  BAUBAU: [-5.4633, 122.6012],
  'BAU-BAU': [-5.4633, 122.6012],
  KOLAKA: [-4.0518, 121.5948],
  'KOLAKA UTARA': [-3.4959, 120.9163],
  'KOLAKA TIMUR': [-4.0342, 121.8608],
  KONAWE: [-3.8548, 122.0558],
  'KONAWE SELATAN': [-4.3364, 122.435],
  'KONAWE UTARA': [-3.4148, 122.2564],
  MUNA: [-4.8323, 122.7176],
  BOMBANA: [-4.775, 121.802],
  BUTON: [-5.3025, 122.9056],
  WAKATOBI: [-5.319, 123.595],

  // === SULAWESI UTARA, TENGAH, GORONTALO ===
  MANADO: [1.4748, 124.8421],
  BITUNG: [1.4404, 125.1217],
  TOMOHON: [1.3236, 124.8392],
  MINAHASA: [1.3144, 124.909],
  KOTAMOBAGU: [0.7333, 124.3167],
  GORONTALO: [0.5435, 123.0595],
  PALU: [-0.8917, 119.8707],
  POSO: [-1.3959, 120.7524],
  LUWUK: [-0.9516, 122.7875],
  DONGGALA: [-0.674, 119.7441],
  TOLI: [1.0386, 120.8172],
  TOLITOLI: [1.0386, 120.8172],

  // === MALUKU & MALUKU UTARA ===
  AMBON: [-3.6954, 128.1814],
  'MALUKU TENGAH': [-3.2974, 128.9675],
  TUAL: [-5.6316, 132.7475],
  'SERAM BAGIAN BARAT': [-3.1038, 128.3489],
  'SERAM BAGIAN TIMUR': [-3.1879, 130.506],
  BURU: [-3.376, 126.688],
  TERNATE: [0.7893, 127.3636],
  TIDORE: [0.6844, 127.402],
  HALMAHERA: [0.85, 127.8],

  // === PAPUA (6 PROV) ===
  JAYAPURA: [-2.5916, 140.669],
  SORONG: [-0.8761, 131.2558],
  MANOKWARI: [-0.8615, 134.062],
  TIMIKA: [-4.5446, 136.8874],
  MIMIKA: [-4.5446, 136.8874],
  MERAUKE: [-8.4991, 140.4049],
  BIAK: [-1.179, 136.082],
  NABIRE: [-3.3667, 135.5],
  WAMENA: [-4.0942, 138.9437],

  // === KALIMANTAN ===
  PONTIANAK: [-0.0263, 109.3425],
  SINGKAWANG: [0.9061, 108.985],
  PALANGKARAYA: [-2.2161, 113.9135],
  'PALANGKA RAYA': [-2.2161, 113.9135],
  BANJARMASIN: [-3.3194, 114.5908],
  BANJARBARU: [-3.4403, 114.8327],
  BALIKPAPAN: [-1.2379, 116.8529],
  SAMARINDA: [-0.5022, 117.1536],
  BONTANG: [0.1333, 117.5],
  TARAKAN: [3.3, 117.6333],

  // === SUMATERA ===
  'BANDA ACEH': [5.5483, 95.3238],
  MEDAN: [3.5952, 98.6722],
  BINJAI: [3.6001, 98.4854],
  'PEMATANG SIANTAR': [2.9595, 99.0687],
  PADANG: [-0.9471, 100.4172],
  BUKITTINGGI: [-0.3056, 100.3692],
  PEKANBARU: [0.5071, 101.4478],
  DUMAI: [1.6667, 101.45],
  BATAM: [1.0456, 104.0305],
  TANJUNGPINANG: [0.9168, 104.4433],
  JAMBI: [-1.6101, 103.6131],
  PALEMBANG: [-2.9761, 104.7754],
  BENGKULU: [-3.8004, 102.2655],
  'BANDAR LAMPUNG': [-5.4292, 105.2611],
  LAMPUNG: [-5.4292, 105.2611],
  'PANGKAL PINANG': [-2.1291, 106.112],
};

function cleanCityName(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\./g, ' ')
    .replace(/^(KOTA\s+ADM\s+|KABUPATEN\s+|KAB\s+|KOTA\s+)/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatCityDisplay(raw: string): string {
  const cleaned = cleanCityName(raw);
  return cleaned
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Resolve any Indonesian city/regency name to projected (x, y) map coordinates
 * inside the 1000 x 370 coordinate system of indonesiaMapData.ts.
 * If the city is not listed, deterministically place it near its province centroid.
 */
export function resolveCityMapPoint(
  rawCity: string,
  provCx: number,
  provCy: number,
  fallbackIndex = 0
): { x: number; y: number; exact: boolean } {
  const cleaned = cleanCityName(rawCity);

  // Direct match
  const direct = CITY_LAT_LNG[cleaned];
  if (direct) {
    const p = projectLatLng(direct[0], direct[1]);
    return { ...p, exact: true };
  }

  // Fuzzy prefix/substring match (e.g., "SIDOARJO KOTA" -> "SIDOARJO", "KAB GRESIK" -> "GRESIK")
  for (const [key, coords] of Object.entries(CITY_LAT_LNG)) {
    if (key.length >= 4 && (cleaned.includes(key) || key.includes(cleaned))) {
      const p = projectLatLng(coords[0], coords[1]);
      return { ...p, exact: true };
    }
  }

  // Deterministic neat spiral offset around parent province centroid
  const angle = fallbackIndex * 2.39996; // golden angle
  const radius = Math.min(18, 4 + Math.sqrt(fallbackIndex + 1) * 3.8);
  return {
    x: Number((provCx + Math.cos(angle) * radius).toFixed(2)),
    y: Number((provCy + Math.sin(angle) * radius * 0.65).toFixed(2)),
    exact: false,
  };
}
