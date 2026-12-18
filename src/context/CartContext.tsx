import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

import type { ReactNode } from "react";
import { getActiveTenantSlug, getTenantStorageKey, subscribeActiveTenant } from "../lib/tenantScope";

export type Product = {
  id: number;
  productId?: number;
  name: string;
  description: string;
  price: number;
  size: string;
  image: string;

  quantity?: number;

  observation?: string;

  extras?: {
    id: number | string;
    name: string;
    price: number;
    category?: string;
  }[];

  promotionalPrice?: number;
  promotionActive?: boolean;
};
export type CartItem = Product & {
  quantity: number;
};

type CartContextType = {
  cartItems: CartItem[];

  addToCart: (product: Product) => void;

  removeFromCart: (id: number) => void;

  increaseQuantity: (id: number) => void;

  decreaseQuantity: (id: number) => void;

  clearCart: () => void;

  totalPrice: number;

  totalItems: number;
};

const CartContext = createContext<CartContextType | null>(null);

type ProviderProps = {
  children: ReactNode;
};

export function CartProvider({ children }: ProviderProps) {
  const [tenantKey, setTenantKey] = useState(() => getActiveTenantSlug());
  const [cartItems, setCartItems] = useState<CartItem[]>([]);

  useEffect(() => {
    return subscribeActiveTenant(() => {
      setTenantKey(getActiveTenantSlug());
    });
  }, []);

  // Carrega do LocalStorage isolado por restaurante
  useEffect(() => {
    try {
      const savedCart = localStorage.getItem(getTenantStorageKey("nuvora_cart"));
      setCartItems(savedCart ? JSON.parse(savedCart) : []);
    } catch {
      setCartItems([]);
    }
  }, [tenantKey]);

  // Salva no LocalStorage isolado por restaurante
  useEffect(() => {
    try {
      localStorage.setItem(getTenantStorageKey("nuvora_cart"), JSON.stringify(cartItems));
    } catch {
      // ignore
    }
  }, [cartItems, tenantKey]);

  const addToCart = (product: Product) => {
    setCartItems((currentItems) => {
      const serializeExtras = (exts?: { id: number | string }[]) =>
        (exts || []).map((e) => String(e.id)).sort().join(",");
      const incomingProductId = product.productId ?? product.id;

      const existingItem = currentItems.find(
        (item) =>
          (item.productId ?? item.id) === incomingProductId &&
          item.name === product.name &&
          item.size === product.size &&
          (item.observation || "") === (product.observation || "") &&
          serializeExtras(item.extras) === serializeExtras(product.extras)
      );

      if (existingItem) {
        return currentItems.map((item) =>
          item === existingItem
            ? {
              ...item,
              quantity:
                item.quantity +
                (product.quantity || 1),
            }
            : item
        );
      }

      const idAlreadyUsed = currentItems.some((item) => item.id === product.id);
      const lineId = idAlreadyUsed
        ? Date.now() + Math.floor(Math.random() * 10000)
        : product.id;

      return [
        ...currentItems,
        {
          ...product,
          id: lineId,
          productId: incomingProductId,

          price:
            product.promotionActive &&
              product.promotionalPrice
              ? product.promotionalPrice
              : product.price,

          quantity:
            product.quantity || 1,
        },
      ];
    });
  };
  const removeFromCart = (id: number) => {
    setCartItems((currentItems) =>
      currentItems.filter((item) => item.id !== id)
    );
  };

  const increaseQuantity = (id: number) => {
    setCartItems((currentItems) =>
      currentItems.map((item) =>
        item.id === id
          ? {
            ...item,
            quantity: item.quantity + 1,
          }
          : item
      )
    );
  };

  const decreaseQuantity = (id: number) => {
    setCartItems((currentItems) =>
      currentItems
        .map((item) =>
          item.id === id
            ? {
              ...item,
              quantity: item.quantity - 1,
            }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const clearCart = () => {
    setCartItems([]);
  };

  const totalPrice = cartItems.reduce(
    (acc, item) => acc + item.price * item.quantity,
    0
  );

  const totalItems = cartItems.reduce(
    (acc, item) => acc + item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        removeFromCart,
        increaseQuantity,
        decreaseQuantity,
        clearCart,
        totalPrice,
        totalItems,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error(
      "useCart deve ser usado dentro de CartProvider"
    );
  }

  return context;
}