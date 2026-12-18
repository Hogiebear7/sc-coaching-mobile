// Best-effort colour icon for a food search result — an emoji, not a photo,
// matched by keyword against the food's name. This is deliberately the
// fallback tier: log-food.tsx always prefers a food's own imageUrl (a real
// product photo, only ever present for OFF-sourced branded foods) first and
// only reaches for this when there isn't one — i.e. every Common food, every
// user-authored Custom food, and any Branded food OFF has no photo for.

import type { FoodArtKey } from "@/lib/food-art";

// Order matters: the first matching rule wins, so dishes and specific phrases come before single ingredients.
type Rule = { keywords: string[]; icon?: string; art?: FoodArtKey };

const FOOD_ICON_RULES: Rule[] = [
  // Dishes
  { keywords: ["stir-fry", "stir fry"], icon: "🥘" },
  { keywords: ["salad"], icon: "🥗" },
  { keywords: ["bolognese", "spaghetti", "lasagne", "lasagna"], icon: "🍝" },
  { keywords: ["butter chicken", "curry", "dahl", "dhal", "dal", "korma", "tikka"], icon: "🍛" },
  { keywords: ["chili con carne", "chilli con carne", "stew", "casserole", "chili", "chilli"], icon: "🍲" },
  { keywords: ["soup", "broth"], icon: "🍲" },
  { keywords: ["sushi"], icon: "🍣" },
  { keywords: ["ramen", "noodle"], icon: "🍜" },
  { keywords: ["pizza"], icon: "🍕" },
  { keywords: ["burrito", "wrap"], icon: "🌯" },
  { keywords: ["taco", "fajita"], icon: "🌮" },
  { keywords: ["sandwich", "panini", "toastie"], icon: "🥪" },
  { keywords: ["veggie burger", "vegan burger", "plant-based burger", "vegan sausage", "veggie sausage", "quorn"], icon: "🌱" },
  { keywords: ["burger"], icon: "🍔" },

  // Spreads and tubs with no fitting emoji
  { keywords: ["hummus", "houmous"], art: "hummus" },

  // Snacks and sweets (before milk, chocolate and nut rules)
  { keywords: ["protein shake", "meal replacement", "smoothie", "shake"], icon: "🥤" },
  { keywords: ["protein powder", "whey", "casein", "pea protein", "soy protein"], art: "proteinPowder" },
  { keywords: ["protein bar", "energy bar", "granola bar", "cereal bar", "flapjack"], icon: "🍫" },
  { keywords: ["trail mix"], icon: "🥜" },
  { keywords: ["ice cream", "gelato", "sorbet"], icon: "🍨" },
  { keywords: ["cookie", "biscuit"], icon: "🍪" },
  { keywords: ["english muffin"], icon: "🍞" },
  { keywords: ["muffin", "cupcake"], icon: "🧁" },
  { keywords: ["rice cake", "cracker", "oatcake"], icon: "🍘" },
  { keywords: ["pancake", "crepe"], icon: "🥞" },
  { keywords: ["waffle"], icon: "🧇" },
  { keywords: ["cheesecake", "cake", "brownie"], icon: "🍰" },
  { keywords: ["donut", "doughnut"], icon: "🍩" },
  { keywords: ["pretzel"], icon: "🥨" },
  { keywords: ["popcorn"], icon: "🍿" },
  { keywords: ["chips", "crisps", "fries"], icon: "🍟" },

  // Nut and seed butters
  { keywords: ["peanut butter"], art: "peanutButter" },
  { keywords: ["almond butter"], art: "almondButter" },
  { keywords: ["cashew butter", "nut butter", "hazelnut spread", "seed butter", "tahini", "nutella"], art: "nutButter" },

  // Drinks
  { keywords: ["almond milk", "oat milk", "soy milk", "soya milk", "rice milk", "coconut milk"], art: "plantMilk" },
  { keywords: ["chocolate milk"], icon: "🥛" },
  { keywords: ["juice"], icon: "🧃" },
  { keywords: ["coffee", "latte", "cappuccino", "espresso", "americano"], icon: "☕" },
  { keywords: ["tea"], icon: "🍵" },
  { keywords: ["beer", "lager", "cider", "stout"], icon: "🍺" },
  { keywords: ["wine", "prosecco"], icon: "🍷" },
  { keywords: ["soda", "cola", "soft drink", "lemonade", "energy drink"], icon: "🥤" },

  { keywords: ["chocolate"], icon: "🍫" },

  // Breakfast and grains
  { keywords: ["overnight oats", "porridge", "oatmeal", "oats", "granola", "muesli", "bran flakes", "cornflakes", "cereal", "weetabix"], icon: "🥣" },
  { keywords: ["bagel"], icon: "🥯" },
  { keywords: ["croissant", "pastry", "scone"], icon: "🥐" },
  { keywords: ["tortilla", "pitta", "pita", "naan", "flatbread"], icon: "🫓" },
  { keywords: ["english muffin", "toast", "bread", "roll", "baguette", "sourdough"], icon: "🍞" },
  { keywords: ["rice", "risotto"], icon: "🍚" },
  { keywords: ["pasta", "couscous", "macaroni", "penne"], icon: "🍝" },
  { keywords: ["quinoa", "barley", "bulgur", "wheat"], icon: "🌾" },

  // Plant proteins
  { keywords: ["tofu"], art: "tofu" },
  { keywords: ["tempeh"], art: "tempeh" },
  { keywords: ["seitan"], icon: "🌱" },
  { keywords: ["edamame", "split pea", "peas", "mangetout"], art: "peas" },

  // Dairy and fats (yoghurt before fruit, so a flavoured pot reads as yoghurt)
  { keywords: ["yogurt", "yoghurt", "skyr", "kefir", "quark"], art: "yogurt" },
  { keywords: ["cottage cheese", "cream cheese", "cheese", "mozzarella", "parmesan", "feta", "cheddar", "halloumi"], icon: "🧀" },
  { keywords: ["olive oil", "coconut oil", "rapeseed oil", "oil"], art: "oil" },

  // Vegetables with compound names
  { keywords: ["sweet potato"], icon: "🍠" },
  { keywords: ["butternut", "pumpkin", "squash"], icon: "🎃" },
  { keywords: ["green bean"], art: "peas" },
  { keywords: ["aubergine", "eggplant"], icon: "🍆" },

  // Fruit
  { keywords: ["banana"], icon: "🍌" },
  { keywords: ["pineapple"], icon: "🍍" },
  { keywords: ["apple"], icon: "🍎" },
  { keywords: ["orange", "clementine", "mandarin", "satsuma", "grapefruit"], icon: "🍊" },
  { keywords: ["strawberry", "strawberries"], icon: "🍓" },
  { keywords: ["blueberry", "blueberries", "raspberry", "raspberries", "blackberry", "blackberries", "berry", "berries"], icon: "🫐" },
  { keywords: ["grape", "raisin", "sultana"], icon: "🍇" },
  { keywords: ["mango"], icon: "🥭" },
  { keywords: ["watermelon"], icon: "🍉" },
  { keywords: ["melon", "honeydew"], icon: "🍈" },
  { keywords: ["kiwi"], icon: "🥝" },
  { keywords: ["pear"], icon: "🍐" },
  { keywords: ["peach", "nectarine", "apricot"], icon: "🍑" },
  { keywords: ["cherry", "cherries"], icon: "🍒" },
  { keywords: ["date", "prune", "fig"], icon: "🌴" },
  { keywords: ["avocado", "guacamole"], icon: "🥑" },
  { keywords: ["lemon", "lime"], icon: "🍋" },

  // Animal proteins
  { keywords: ["egg white", "egg", "omelette", "omelet", "frittata"], icon: "🥚" },
  { keywords: ["sausage"], icon: "🌭" },
  { keywords: ["bacon"], icon: "🥓" },
  { keywords: ["ham", "pork", "meatball"], icon: "🍖" },
  { keywords: ["chicken"], icon: "🍗" },
  { keywords: ["turkey"], icon: "🦃" },
  { keywords: ["duck"], icon: "🦆" },
  { keywords: ["beef", "steak", "lamb", "mince"], icon: "🥩" },
  { keywords: ["salmon", "cod", "tuna", "fish", "mackerel", "sardine", "haddock", "trout", "hake"], icon: "🐟" },
  { keywords: ["shrimp", "prawn"], icon: "🍤" },
  { keywords: ["crab"], icon: "🦀" },
  { keywords: ["mussel", "shellfish", "oyster"], icon: "🦪" },

  // Vegetables
  { keywords: ["broccoli", "cauliflower"], icon: "🥦" },
  { keywords: ["spinach", "kale", "lettuce", "cabbage", "greens", "rocket"], icon: "🥬" },
  { keywords: ["carrot"], icon: "🥕" },
  { keywords: ["pepper"], icon: "🫑" },
  { keywords: ["cucumber", "zucchini", "courgette", "celery", "asparagus"], icon: "🥒" },
  { keywords: ["tomato", "tomatoes"], icon: "🍅" },
  { keywords: ["onion"], icon: "🧅" },
  { keywords: ["garlic"], icon: "🧄" },
  { keywords: ["potato", "potatoes"], icon: "🥔" },
  { keywords: ["mushroom"], icon: "🍄" },
  { keywords: ["sweetcorn", "corn"], icon: "🌽" },

  // Nuts, seeds, legumes and the rest
  { keywords: ["almond"], art: "almonds" },
  { keywords: ["peanut", "cashew", "walnut", "pistachio", "pecan", "hazelnut", "nuts"], icon: "🥜" },
  { keywords: ["seed", "flaxseed", "chia"], icon: "🌰" },
  { keywords: ["bean", "chickpea", "lentil"], icon: "🫘" },
  { keywords: ["coconut"], icon: "🥥" },
  { keywords: ["butter"], icon: "🧈" },
  { keywords: ["milk", "cream"], icon: "🥛" },
  { keywords: ["honey", "jam", "syrup"], icon: "🍯" },
  { keywords: ["water"], icon: "💧" },
];

const DEFAULT_FOOD_ICON = "🍽️";

// Whole words only, plural allowed: "boiled" must not match "oil", nor "eggplant" "egg".
const MATCHERS = FOOD_ICON_RULES.map((rule) => ({ rule, re: new RegExp(`(^|[^a-z])(${rule.keywords.join("|")})(s|es)?($|[^a-z])`) }));

export type FoodVisual = { art: FoodArtKey } | { emoji: string };

/** The picture for a food name: one of our drawings, or an emoji. */
export function visualForFood(name: string): FoodVisual {
  const n = name.toLowerCase();
  const hit = MATCHERS.find((m) => m.re.test(n))?.rule;
  if (hit?.art) return { art: hit.art };
  return { emoji: hit?.icon ?? DEFAULT_FOOD_ICON };
}
