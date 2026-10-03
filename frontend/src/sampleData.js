// SAMPLE DATA for the Weeks 1-2 interface preview. It mirrors the seed data in
// backend/scripts/seed_data.py and is replaced by API calls in Weeks 3-4.
// Names and phone numbers are synthetic. Telemetry is simulated.

export const farmers = [
  { id: 1, name: 'Achol Akol', phone: '+211900000001', county: 'Juba', node: 'NODE-JUBA-SORG-001' },
  { id: 2, name: 'Deng Bol', phone: '+211900000002', county: 'Juba', node: 'NODE-JUBA-GNUT-001' },
  { id: 3, name: 'Nyibol Chol', phone: '+211900000003', county: 'Juba', node: null },
  { id: 4, name: 'Garang Dau', phone: '+211900000004', county: 'Juba', node: null },
  { id: 5, name: 'Ayen Lual', phone: '+211900000005', county: 'Juba', node: null },
  { id: 6, name: 'Majok Mabior', phone: '+211900000006', county: 'Juba', node: null },
]

export const nodes = [
  { uid: 'NODE-JUBA-SORG-001', farmer: 'Achol Akol', crop: 'Sorghum', county: 'Juba', moisture: 18.5, temp: 34.2, status: 'ACTIVE', seen: '2 min ago' },
  { uid: 'NODE-JUBA-GNUT-001', farmer: 'Deng Bol', crop: 'Groundnut', county: 'Juba', moisture: 41.0, temp: 31.8, status: 'ACTIVE', seen: '2 min ago' },
  { uid: 'NODE-BOR-SORG-001', farmer: 'Achol Akol (Bor)', crop: 'Sorghum', county: 'Bor', moisture: 33.6, temp: 36.9, status: 'ACTIVE', seen: '3 min ago' },
  { uid: 'NODE-BOR-GNUT-001', farmer: 'Deng Bol (Bor)', crop: 'Groundnut', county: 'Bor', moisture: 28.4, temp: 37.1, status: 'INACTIVE', seen: '2 days ago' },
]

export const rules = [
  { id: 1, crop: 'Sorghum', metric: 'Soil moisture', test: 'below 20 %', severity: 'CRITICAL', template: 'moisture_low_en', active: true },
  { id: 2, crop: 'Sorghum', metric: 'Temperature', test: 'above 38 °C', severity: 'WARNING', template: 'heat_stress_en', active: true },
  { id: 3, crop: 'Sorghum', metric: 'Agronomic index', test: 'below 30', severity: 'WARNING', template: 'nutrient_low_en', active: true },
  { id: 4, crop: 'Groundnut', metric: 'Soil moisture', test: 'below 25 %', severity: 'CRITICAL', template: 'moisture_low_en', active: true },
  { id: 5, crop: 'Groundnut', metric: 'Temperature', test: 'above 36 °C', severity: 'WARNING', template: 'heat_stress_en', active: true },
  { id: 6, crop: 'Groundnut', metric: 'Agronomic index', test: 'below 35', severity: 'WARNING', template: 'nutrient_low_en', active: false },
]

export const sms = [
  { id: 5, to: '+211900000001', body: 'KILIMOSMART: Soil moisture low (18.5%). Irrigate or mulch if water is available. Reply not required.', status: 'SENT', provider: 'LOG', at: 'Today 14:30' },
  { id: 4, to: '+211900000102', body: 'KILIMOSMART: High temperature (38.4C). Water early or late in the day and shade seedlings if you can. Reply not required.', status: 'SENT', provider: 'LOG', at: 'Today 13:05' },
  { id: 3, to: '+211900000002', body: 'KILIMOSMART: Nutrient index low (33.0). Ask your cooperative about compost or manure. Reply not required.', status: 'QUEUED', provider: 'LOG', at: 'Today 11:40' },
  { id: 2, to: '+211900000001', body: 'KILIMOSMART: Soil moisture low (19.2%). Irrigate or mulch if water is available. Reply not required.', status: 'FAILED', provider: 'AFRICAS_TALKING', at: 'Yesterday 16:12' },
]

export const listings = [
  { id: 1, cooperative: 'Juba Farmers Cooperative (demo)', county: 'Juba', crop: 'Sorghum', volumeKg: 4200, price: 850, status: 'AVAILABLE' },
  { id: 2, cooperative: 'Juba Farmers Cooperative (demo)', county: 'Juba', crop: 'Groundnut', volumeKg: 1300, price: 2100, status: 'AVAILABLE' },
  { id: 3, cooperative: 'Bor Farmers Cooperative (demo)', county: 'Bor', crop: 'Sorghum', volumeKg: 5600, price: 780, status: 'AVAILABLE' },
  { id: 4, cooperative: 'Bor Farmers Cooperative (demo)', county: 'Bor', crop: 'Groundnut', volumeKg: 900, price: 2050, status: 'RESERVED' },
  { id: 5, cooperative: 'Bor Farmers Cooperative (demo)', county: 'Bor', crop: 'Sorghum', volumeKg: 2000, price: 800, status: 'SOLD' },
]

export const formatKg = (n) => new Intl.NumberFormat('en').format(n)
