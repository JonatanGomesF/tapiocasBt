import type { ProductExtra } from "./products";

export type { ProductExtra };

export const extras: ProductExtra[] = [
  // Adicionais Salgados
  {
    id: 1,
    name: "Mussarela Extra",
    price: 5.0,
    category: "Adicionais Salgados",
    available: true,
  },
  {
    id: 2,
    name: "Catupiry Original",
    price: 5.5,
    category: "Adicionais Salgados",
    available: true,
  },
  {
    id: 3,
    name: "Cream Cheese",
    price: 5.5,
    category: "Adicionais Salgados",
    available: true,
  },
  {
    id: 4,
    name: "Cheddar Cremoso",
    price: 5.0,
    category: "Adicionais Salgados",
    available: true,
  },
  {
    id: 5,
    name: "Borda Rendada de Queijo",
    price: 6.0,
    category: "Adicionais Salgados",
    available: true,
  },
  {
    id: 6,
    name: "Orégano / Tomate",
    price: 0,
    category: "Adicionais Salgados",
    available: true,
  },
  // Adicionais Doces
  {
    id: 7,
    name: "Nutella Extra",
    price: 8.0,
    category: "Adicionais Doces",
    available: true,
  },
  {
    id: 8,
    name: "Leite Condensado",
    price: 4.0,
    category: "Adicionais Doces",
    available: true,
  },
  {
    id: 9,
    name: "Leite Ninho",
    price: 5.0,
    category: "Adicionais Doces",
    available: true,
  },
  {
    id: 10,
    name: "Morango Extra",
    price: 6.0,
    category: "Adicionais Doces",
    available: true,
  },
  {
    id: 11,
    name: "Banana Extra",
    price: 3.5,
    category: "Adicionais Doces",
    available: true,
  },
  // Refrigerantes
  {
    id: 12,
    name: "Coca-Cola Lata 350ml",
    price: 6.0,
    category: "Bebidas",
    available: true,
  },
  {
    id: 13,
    name: "Guaraná Lata 350ml",
    price: 6.0,
    category: "Bebidas",
    available: true,
  },
];

export function getDefaultExtrasForProduct(productNameOrCategory?: string): ProductExtra[] {
  const lower = (productNameOrCategory || "").toLowerCase();
  const isSweet = /doce|nutella|banana|coco|morango|uva|ninho|romeu|julieta|contraste|tapiocas-doces/.test(
    lower
  );

  if (isSweet) {
    return [
      { id: "doce-1", name: "Nutella Extra", price: 8.0, category: "Adicionais", available: true },
      { id: "doce-2", name: "Leite Condensado", price: 4.0, category: "Adicionais", available: true },
      { id: "doce-3", name: "Leite Ninho", price: 5.0, category: "Adicionais", available: true },
      { id: "doce-4", name: "Morango Extra", price: 6.0, category: "Adicionais", available: true },
      { id: "doce-5", name: "Banana Extra", price: 3.5, category: "Adicionais", available: true },
      { id: "doce-6", name: "Coco Ralado Extra", price: 3.5, category: "Adicionais", available: true },
      { id: "beb-1", name: "Coca-Cola Lata 350ml", price: 6.0, category: "Bebidas", available: true },
      { id: "beb-2", name: "Guaraná Lata 350ml", price: 6.0, category: "Bebidas", available: true },
    ];
  }

  return [
    { id: "sal-1", name: "Mussarela Extra", price: 5.0, category: "Adicionais", available: true },
    { id: "sal-2", name: "Catupiry Original", price: 5.5, category: "Adicionais", available: true },
    { id: "sal-3", name: "Cream Cheese", price: 5.5, category: "Adicionais", available: true },
    { id: "sal-4", name: "Cheddar Cremoso", price: 5.0, category: "Adicionais", available: true },
    { id: "sal-5", name: "Borda Rendada de Queijo", price: 6.0, category: "Adicionais", available: true },
    { id: "sal-6", name: "Orégano / Tomate", price: 0, category: "Adicionais", available: true },
    { id: "beb-1", name: "Coca-Cola Lata 350ml", price: 6.0, category: "Bebidas", available: true },
    { id: "beb-2", name: "Guaraná Lata 350ml", price: 6.0, category: "Bebidas", available: true },
  ];
}
