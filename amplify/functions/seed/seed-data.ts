/** Simulated data for the hackathon demo. All names are fictional; coordinates are real Delhi neighbourhoods. */

export const DEMO_PASSWORD = 'WarmRoute@2026';
export const DEMO_DOMAIN = 'warmroute.demo';

export interface SeedShelter {
  key: string; nameEn: string; nameHi: string; area: string; lat: number; lng: number;
  category: 'men' | 'women' | 'family' | 'special'; bedsTotal: number; bedsOccupied: number; blanketsInStock: number;
  hasHotWater: boolean; hasToilet: boolean; womenStaff: boolean; open24h: boolean; ngo: string; baseQuality: number;
}

export const SHELTERS: SeedShelter[] = [
  { key: 'aiims', nameEn: 'AIIMS Gate Rain Basera', nameHi: 'एम्स गेट रैन बसेरा', area: 'AIIMS', lat: 28.5672, lng: 77.21, category: 'family', bedsTotal: 120, bedsOccupied: 118, blanketsInStock: 22, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: true, ngo: 'Garmi Foundation', baseQuality: 3.4 },
  { key: 'kashmere', nameEn: 'Kashmere Gate ISBT Shelter', nameHi: 'कश्मीरी गेट ISBT रैन बसेरा', area: 'Kashmere Gate', lat: 28.6675, lng: 77.228, category: 'men', bedsTotal: 150, bedsOccupied: 147, blanketsInStock: 18, hasHotWater: false, hasToilet: true, womenStaff: false, open24h: true, ngo: 'Saathi Night Patrol', baseQuality: 2.8 },
  { key: 'sarai', nameEn: 'Sarai Kale Khan Shelter', nameHi: 'सराय काले ख़ाँ रैन बसेरा', area: 'Sarai Kale Khan', lat: 28.589, lng: 77.256, category: 'men', bedsTotal: 80, bedsOccupied: 61, blanketsInStock: 45, hasHotWater: true, hasToilet: true, womenStaff: false, open24h: false, ngo: 'Raahat Volunteers', baseQuality: 3.6 },
  { key: 'nizamuddin', nameEn: 'Nizamuddin Family Shelter', nameHi: 'निज़ामुद्दीन परिवार रैन बसेरा', area: 'Nizamuddin', lat: 28.588, lng: 77.251, category: 'family', bedsTotal: 90, bedsOccupied: 38, blanketsInStock: 70, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: true, ngo: 'Garmi Foundation', baseQuality: 4.1 },
  { key: 'yamuna', nameEn: 'Yamuna Pushta Shelter Complex', nameHi: 'यमुना पुश्ता रैन बसेरा परिसर', area: 'Yamuna Pushta', lat: 28.656, lng: 77.24, category: 'men', bedsTotal: 200, bedsOccupied: 196, blanketsInStock: 15, hasHotWater: false, hasToilet: true, womenStaff: false, open24h: true, ngo: 'Saathi Night Patrol', baseQuality: 2.6 },
  { key: 'jama', nameEn: 'Jama Masjid Women\'s Shelter', nameHi: 'जामा मस्जिद महिला रैन बसेरा', area: 'Jama Masjid', lat: 28.6507, lng: 77.2334, category: 'women', bedsTotal: 50, bedsOccupied: 41, blanketsInStock: 30, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: true, ngo: 'Raahat Volunteers', baseQuality: 3.9 },
  { key: 'rohini', nameEn: 'Rohini Sector 3 Shelter', nameHi: 'रोहिणी सेक्टर 3 रैन बसेरा', area: 'Rohini', lat: 28.738, lng: 77.083, category: 'family', bedsTotal: 100, bedsOccupied: 31, blanketsInStock: 85, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: true, ngo: 'Garmi Foundation', baseQuality: 4.2 },
  { key: 'dwarka', nameEn: 'Dwarka Sector 10 Shelter', nameHi: 'द्वारका सेक्टर 10 रैन बसेरा', area: 'Dwarka', lat: 28.5921, lng: 77.046, category: 'men', bedsTotal: 100, bedsOccupied: 27, blanketsInStock: 90, hasHotWater: true, hasToilet: true, womenStaff: false, open24h: false, ngo: 'Raahat Volunteers', baseQuality: 4.0 },
  { key: 'lajpat', nameEn: 'Lajpat Nagar Special Care Shelter', nameHi: 'लाजपत नगर विशेष देखभाल रैन बसेरा', area: 'Lajpat Nagar', lat: 28.5677, lng: 77.2433, category: 'special', bedsTotal: 40, bedsOccupied: 29, blanketsInStock: 35, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: true, ngo: 'Garmi Foundation', baseQuality: 3.8 },
  { key: 'karol', nameEn: 'Karol Bagh Shelter', nameHi: 'करोल बाग़ रैन बसेरा', area: 'Karol Bagh', lat: 28.6519, lng: 77.1909, category: 'men', bedsTotal: 70, bedsOccupied: 52, blanketsInStock: 28, hasHotWater: false, hasToilet: true, womenStaff: false, open24h: false, ngo: 'Saathi Night Patrol', baseQuality: 3.2 },
  { key: 'okhla', nameEn: 'Okhla Phase 2 Shelter', nameHi: 'ओखला फ़ेज़ 2 रैन बसेरा', area: 'Okhla', lat: 28.5355, lng: 77.271, category: 'family', bedsTotal: 60, bedsOccupied: 44, blanketsInStock: 40, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: false, ngo: 'Raahat Volunteers', baseQuality: 3.5 },
  { key: 'shahdara', nameEn: 'Shahdara Shelter', nameHi: 'शाहदरा रैन बसेरा', area: 'Shahdara', lat: 28.673, lng: 77.289, category: 'men', bedsTotal: 80, bedsOccupied: 66, blanketsInStock: 25, hasHotWater: false, hasToilet: true, womenStaff: false, open24h: true, ngo: 'Saathi Night Patrol', baseQuality: 3.0 },
  { key: 'paharganj', nameEn: 'Paharganj Shelter', nameHi: 'पहाड़गंज रैन बसेरा', area: 'Paharganj', lat: 28.6448, lng: 77.2167, category: 'men', bedsTotal: 90, bedsOccupied: 83, blanketsInStock: 20, hasHotWater: true, hasToilet: true, womenStaff: false, open24h: true, ngo: 'Raahat Volunteers', baseQuality: 3.3 },
  { key: 'saket', nameEn: 'Saket Women & Children Shelter', nameHi: 'साकेत महिला एवं बाल रैन बसेरा', area: 'Saket', lat: 28.5245, lng: 77.2066, category: 'women', bedsTotal: 45, bedsOccupied: 22, blanketsInStock: 50, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: true, ngo: 'Garmi Foundation', baseQuality: 4.3 },
  { key: 'chandni', nameEn: 'Chandni Chowk Shelter', nameHi: 'चाँदनी चौक रैन बसेरा', area: 'Chandni Chowk', lat: 28.6506, lng: 77.2303, category: 'men', bedsTotal: 110, bedsOccupied: 104, blanketsInStock: 19, hasHotWater: false, hasToilet: true, womenStaff: false, open24h: true, ngo: 'Saathi Night Patrol', baseQuality: 2.9 },
  { key: 'anand', nameEn: 'ISBT Anand Vihar Special Shelter', nameHi: 'ISBT आनंद विहार विशेष रैन बसेरा', area: 'Anand Vihar', lat: 28.6469, lng: 77.3159, category: 'special', bedsTotal: 60, bedsOccupied: 35, blanketsInStock: 38, hasHotWater: true, hasToilet: true, womenStaff: true, open24h: true, ngo: 'Raahat Volunteers', baseQuality: 3.7 },
];

export const NGOS = ['Saathi Night Patrol', 'Garmi Foundation', 'Raahat Volunteers'];

export const OFFICERS = [
  { n: 1, name: 'Arjun Mehra', ngo: 'Saathi Night Patrol', lat: 28.6448, lng: 77.2167, vehicle: 'two_wheeler', blankets: 8, rating: 4.7, simulated: false },
  { n: 2, name: 'Farida Khan', ngo: 'Garmi Foundation', lat: 28.5880, lng: 77.2420, vehicle: 'car', blankets: 15, rating: 4.8, simulated: true },
  { n: 3, name: 'Ravi Sharma', ngo: 'Raahat Volunteers', lat: 28.6620, lng: 77.2330, vehicle: 'walk', blankets: 4, rating: 4.4, simulated: true },
  { n: 4, name: 'Meena Joshi', ngo: 'Garmi Foundation', lat: 28.5700, lng: 77.2200, vehicle: 'two_wheeler', blankets: 10, rating: 4.6, simulated: true },
  { n: 5, name: 'Sanjay Yadav', ngo: 'Saathi Night Patrol', lat: 28.6530, lng: 77.2250, vehicle: 'van', blankets: 40, rating: 4.5, simulated: true },
  { n: 6, name: 'Imran Qureshi', ngo: 'Raahat Volunteers', lat: 28.6350, lng: 77.2240, vehicle: 'walk', blankets: 3, rating: 4.2, simulated: true },
  { n: 7, name: 'Pooja Verma', ngo: 'Garmi Foundation', lat: 28.6100, lng: 77.2300, vehicle: 'car', blankets: 12, rating: 4.9, simulated: true },
  { n: 8, name: 'Deepak Negi', ngo: 'Saathi Night Patrol', lat: 28.6700, lng: 77.2500, vehicle: 'two_wheeler', blankets: 6, rating: 3.9, simulated: true },
  { n: 9, name: 'Anita Rawat', ngo: 'Raahat Volunteers', lat: 28.5950, lng: 77.2000, vehicle: 'walk', blankets: 5, rating: 4.3, simulated: true },
  { n: 10, name: 'Harpreet Singh', ngo: 'Saathi Night Patrol', lat: 28.6400, lng: 77.2600, vehicle: 'car', blankets: 20, rating: 4.6, simulated: true },
] as const;

export const MOHALLAS = ['Lajpat Nagar', 'Karol Bagh', 'Mayur Vihar', 'Rohini', 'Dwarka', 'Chandni Chowk', 'Saket'];

export const CITIZENS = [
  'Aarav Gupta', 'Ishita Bansal', 'Kabir Malhotra', 'Neha Arora', 'Rohan Kapoor', 'Simran Kaur', 'Vikram Chauhan', 'Zoya Siddiqui',
  'Aditya Rana', 'Priya Nair', 'Manish Tiwari', 'Sana Mirza', 'Kunal Bhatia', 'Tanvi Saxena', 'Yusuf Ali',
];

export const DEMO_LANDMARKS = [
  { landmark: 'Kashmere Gate ISBT, platform 3 side', lat: 28.6681, lng: 77.2287, people: 2, needs: ['elderly', 'no_blanket'], note: 'Do buzurg log footpath par so rahe hain, kambal nahi hai' },
  { landmark: 'Hazrat Nizamuddin station, east gate', lat: 28.5893, lng: 77.2535, people: 3, needs: ['woman', 'child', 'no_blanket'], note: 'A mother with two small children near the gate' },
  { landmark: 'AIIMS Metro, gate 2', lat: 28.5686, lng: 77.2075, people: 1, needs: ['unwell'], note: 'Man coughing badly, waiting for a patient' },
  { landmark: 'Yamuna Pushta, below the flyover', lat: 28.6582, lng: 77.2445, people: 1, needs: [], note: 'Someone sleeping alone under the flyover' },
];

export const NIGHT_TEMPS = [9.4, 8.1, 7.6, 6.2, 5.8, 7.0, 8.8, 10.2, 9.1, 6.9, 5.1, 4.4, 4.0, 3.6, 4.8, 6.3, 7.7, 8.4, 6.6, 5.5, 4.9, 3.9, 3.2, 4.1, 5.0, 6.1, 5.4, 4.6];

export const FEEDBACK_COMMENTS = [
  ['Toilets were dirty and there was no water at night', 'sanitation'],
  ['Staff were kind and gave us tea', 'staff'],
  ['Felt safe, a guard was there all night', 'safety'],
  ['Bahut thand thi, kambal kam pade', 'cold'],
  ['Garam paani nahi tha', 'water'],
  ['Khana accha tha, dal roti mili', 'food'],
  ['Someone was drunk and fighting, did not feel safe', 'safety'],
  ['शौचालय बहुत गंदा था', 'sanitation'],
  ['स्टाफ़ का व्यवहार अच्छा था', 'staff'],
  ['Clean blankets and a warm room', 'cold'],
  ['Badbu aa rahi thi, safai nahi hui', 'sanitation'],
  ['Women staff were helpful with the children', 'staff'],
];

export const POSTS = [
  { type: 'drive', author: 2, text: 'Our college NSS team distributed 120 blankets at Yamuna Pushta last night with Saathi Night Patrol. The officers knew exactly where they were needed. 🙏' },
  { type: 'thanks', author: 0, text: 'Reported an elderly man near Paharganj at 1 AM — an officer reached in 9 minutes and he got a bed at Nizamuddin. Thank you WarmRoute.' },
  { type: 'story', author: 5, text: 'रात 11 बजे कश्मीरी गेट पर दो बच्चों के साथ एक माँ दिखीं। 10 मिनट में कार्यकर्ता आ गईं और उन्हें परिवार वाले रैन बसेरे ले गईं। सबको धन्यवाद।' },
  { type: 'review', author: 3, text: 'Visited the Saket women and children shelter — clean, warm and the staff were wonderful.', shelter: 'saket' },
  { type: 'story', author: 8, text: 'Learned today: never sleep with an angithi burning in a closed room. Carbon monoxide has no smell. Please share with your family.' },
];
