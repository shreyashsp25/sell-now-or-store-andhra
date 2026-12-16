// A picture for each crop, so farmers can find theirs without reading. Crops added later get their picture
// from the daily data (index.json), filled in by loadIndex().
export const CROP_ICON: Record<string, string> = {
  Paddy: "🌾", Rice: "🍚", Maize: "🌽", Jowar: "🌿", "Bengal Gram": "🫘", "Black Gram": "⚫", "Red Gram": "🟤",
  Groundnut: "🥜", Sunflower: "🌻", "Castor Seed": "🌱", Cotton: "☁️", Turmeric: "🟡", "Dry Chillies": "🌶️", Ajwain: "🍃",
  Jaggery: "🟫", Onion: "🧅", Potato: "🥔", Tomato: "🍅", Brinjal: "🍆", "Green Chilli": "🫑", Cabbage: "🥬",
  "Ridge Gourd": "🥒", "Cluster Beans": "🫛", Lemon: "🍋", Lime: "🍋",
};
export const cropIcon = (name: string) => CROP_ICON[name] ?? "🌱";
export const STORAGE_ICON: Record<string, string> = {
  "Home storage in bags": "🏠", Warehouse: "🏬", "Poor home storage": "🏚️", "Cold storage": "❄️", "Farm storage": "🌾",
  "Farm ventilated storage": "🛖", "Well-managed storage": "🏗️", "Farm heap": "⛰️", "No costs (price only)": "➖",
  "No costs (price effect only)": "➖",
};
