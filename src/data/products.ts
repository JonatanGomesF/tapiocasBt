import bananaCanelaImg from "../assets/tapiocas/banana-canela.jpg";
import cocoClassicaImg from "../assets/tapiocas/coco-classica.jpg";
import cocoRendadaImg from "../assets/tapiocas/coco-rendada.jpg";
import doceDeLeiteImg from "../assets/tapiocas/doce-de-leite.jpg";
import doceDeLeiteBananaImg from "../assets/tapiocas/doce-de-leite-banana.jpg";
import nutellaBananaImg from "../assets/tapiocas/nutella-banana.jpg";
import nutellaMorangoImg from "../assets/tapiocas/nutella-morango.jpg";
import nutellaNinhoImg from "../assets/tapiocas/nutella-ninho.jpg";
import nutellaUvaImg from "../assets/tapiocas/nutella-uva.jpg";
import romeuEJulietaImg from "../assets/tapiocas/romeu-e-julieta.jpg";
import tapiocaDoceContrasteImg from "../assets/tapiocas/tapioca-doce-contraste.jpg";

import bauruImg from "../assets/tapiocas/bauru.jpg";
import calabresaCheddarImg from "../assets/tapiocas/calabresa-cheddar.jpg";
import calabresaCreamCheeseImg from "../assets/tapiocas/calabresa-cream-cheese.jpg";
import carneSecaRendadaImg from "../assets/tapiocas/carne-seca-rendada.jpg";
import frangoCatupiryImg from "../assets/tapiocas/frango-catupiry.jpg";
import frangoCreamCheeseImg from "../assets/tapiocas/frango-cream-cheese.jpg";
import pizzaImg from "../assets/tapiocas/pizza.jpg";
import presuntoQueijoImg from "../assets/tapiocas/presunto-queijo.jpg";

export type PizzaSizeKey = "media" | "grande" | "familia";

export type ProductSizeOption = {
  label: string;
  price: number;
};

export type ProductExtra = {
  id: string | number;
  name: string;
  price: number;
  category?: string;
  available?: boolean;
  sizes?: PizzaSizeKey[];
};

export type PizzaPrices = {
  media: number;
  grande: number;
  familia: number;
};

export type Product = {
  id: number;
  name: string;
  description: string;
  price: number;
  size: string;
  image: string;
  promotionalPrice?: number;
  promotionActive?: boolean;
  available?: boolean;
  categoryId?: string;
  extras?: ProductExtra[];
  isPizza?: boolean;
  pizzaPrices?: PizzaPrices;
  sizeOptions?: ProductSizeOption[];
};

export const products: Product[] = [
  // ── TAPIOCAS DOCES ──
  {
    id: 1,
    name: "Banana com Canela",
    description: "Banana com Canela",
    price: 17.5,
    size: "Tradicional",
    image: bananaCanelaImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 2,
    name: "Coco Clássica",
    description: "Coco Clássica",
    price: 17.0,
    size: "Tradicional",
    image: cocoClassicaImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 3,
    name: "Coco Rendada",
    description: "Coco Rendada",
    price: 21.0,
    size: "Rendada",
    image: cocoRendadaImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 4,
    name: "Doce de Leite",
    description: "Doce de Leite",
    price: 25.0,
    size: "Tradicional",
    image: doceDeLeiteImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 5,
    name: "Doce de Leite com Banana",
    description: "Doce de Leite com Banana",
    price: 24.0,
    size: "Tradicional",
    image: doceDeLeiteBananaImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 6,
    name: "Nutella com Banana",
    description: "Nutella com Banana",
    price: 34.0,
    size: "Tradicional",
    image: nutellaBananaImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 7,
    name: "Nutella com Morango",
    description: "Nutella com Morango",
    price: 40.5,
    size: "Tradicional",
    image: nutellaMorangoImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 8,
    name: "Nutella com Ninho",
    description: "Nutella com Ninho",
    price: 43.0,
    size: "Tradicional",
    image: nutellaNinhoImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 9,
    name: "Nutella com Uva",
    description: "Nutella com Uva",
    price: 35.0,
    size: "Tradicional",
    image: nutellaUvaImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 10,
    name: "Romeu e Julieta",
    description: "Romeu e Julieta",
    price: 25.0,
    size: "Tradicional",
    image: romeuEJulietaImg,
    categoryId: "tapiocas-doces",
  },
  {
    id: 11,
    name: "Tapioca doce contraste",
    description: "Mussarela banhada com leite condensado",
    price: 25.0,
    size: "Tradicional",
    image: tapiocaDoceContrasteImg,
    categoryId: "tapiocas-doces",
  },

  // ── TAPIOCAS SALGADAS ──
  {
    id: 12,
    name: "Bauru",
    description: "Tapioca recheada com tomate queijo e presunto",
    price: 27.0,
    size: "Tradicional",
    image: bauruImg,
    categoryId: "tapiocas-salgadas",
  },
  {
    id: 13,
    name: "Calabresa com Cheddar",
    description: "Calabresa com Cheddar",
    price: 24.0,
    size: "Tradicional",
    image: calabresaCheddarImg,
    categoryId: "tapiocas-salgadas",
  },
  {
    id: 14,
    name: "Calabresa com Cream Cheese",
    description: "Calabresa com Cream Cheese",
    price: 24.5,
    size: "Tradicional",
    image: calabresaCreamCheeseImg,
    categoryId: "tapiocas-salgadas",
  },
  {
    id: 15,
    name: "Carne Seca Rendada",
    description: "Carne Seca Rendada",
    price: 42.5,
    size: "Rendada",
    image: carneSecaRendadaImg,
    categoryId: "tapiocas-salgadas",
  },
  {
    id: 16,
    name: "Frango com Catupiry",
    description: "Frango com Catupiry",
    price: 27.0,
    size: "Tradicional",
    image: frangoCatupiryImg,
    categoryId: "tapiocas-salgadas",
  },
  {
    id: 17,
    name: "Frango com Cream Cheese",
    description: "Frango com Cream Cheese",
    price: 26.0,
    size: "Tradicional",
    image: frangoCreamCheeseImg,
    categoryId: "tapiocas-salgadas",
  },
  {
    id: 18,
    name: "Pizza",
    description: "Pizza",
    price: 27.0,
    size: "Tradicional",
    image: pizzaImg,
    categoryId: "tapiocas-salgadas",
  },
  {
    id: 19,
    name: "Presunto e Queijo",
    description: "Presunto e Queijo",
    price: 23.5,
    size: "Tradicional",
    image: presuntoQueijoImg,
    categoryId: "tapiocas-salgadas",
  },
];
