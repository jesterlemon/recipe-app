export const AISLES = ["Fruit and veg", "Meat and fish", "Fridge", "Bakery", "Tins, jars and dry", "Frozen", "Anything else"];
const BASE = { kg: ["g", 1000], g: ["g", 1], l: ["ml", 1000], ml: ["ml", 1], tbsp: ["tsp", 3], tsp: ["tsp", 1] };
export const itemKey = s => s.toLowerCase().trim().replace(/\s+/g, " ").replace(/[/]/g, "-");

// meals: [{recipe, serves}] -> one line per thing to buy
export function build(meals) {
  const lines = new Map();
  for (const { recipe, serves } of meals) for (const ing of recipe.ingredients) {
    const key = itemKey(ing.item), k = serves / recipe.serves;
    if (!lines.has(key)) lines.set(key, { key, item: ing.item, aisle: AISLES.includes(ing.aisle) ? ing.aisle : "Anything else", staple: true, sums: {}, size: ing.size || "", for: [] });
    const line = lines.get(key);
    if (!ing.staple) line.staple = false;
    if (ing.amount != null) {
      const [unit, by] = BASE[ing.unit] || [ing.unit || "", 1];
      line.sums[unit] = (line.sums[unit] || 0) + ing.amount * by * k;
    }
    if (!line.for.includes(recipe.name)) line.for.push(recipe.name);
  }
  return [...lines.values()].sort((a, b) => a.item.localeCompare(b.item));
}
// Bought already, unless the plan now needs more than when it was ticked
export const isTicked = (line, tick) => !!tick && Object.entries(line.sums).every(([u, n]) => n <= (tick[u] ?? 0) + 1e-6);
// Weights stay as they are; whole things round up, as shops frown on half an onion
export const parts = line => Object.entries(line.sums).map(([u, n]) =>
  u === "tsp" ? (n >= 3 ? [n / 3, "tbsp"] : [n, "tsp"]) : u === "g" || u === "ml" ? [n, u] : [Math.ceil(n - .05), u]);
