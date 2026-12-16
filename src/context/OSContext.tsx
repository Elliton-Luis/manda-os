"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { OrderStatus, ServiceOrder, ShopProfile } from "@/types/os";
import { DEFAULT_SHOP, SEED_ORDERS } from "@/lib/seed";
import { buildShortShareUrl, publishSharedOrder } from "@/lib/share";

const STORAGE_KEYS = {
  orders: "os-facil:v1:orders",
  shop: "os-facil:v1:shop",
  nextNumber: "os-facil:v1:nextNumber",
};

export type NewOrderInput = Omit<
  ServiceOrder,
  "id" | "number" | "createdAt" | "updatedAt"
>;

interface OSContextValue {
  orders: ServiceOrder[];
  shop: ShopProfile;
  hydrated: boolean;
  createOrder: (input: NewOrderInput) => ServiceOrder;
  updateOrder: (id: string, input: Partial<NewOrderInput>) => void;
  updateOrderStatus: (id: string, status: OrderStatus) => void;
  toggleOrderPaid: (id: string, paymentMethod?: string) => void;
  deleteOrder: (id: string) => void;
  getOrderById: (idOrCode: string) => ServiceOrder | undefined;
  ensureShareUrl: (order: ServiceOrder) => Promise<string>;
  updateShop: (profile: ShopProfile) => void;
  resetDemoData: () => void;
}

const OSContext = createContext<OSContextValue | null>(null);

export function OSProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<ServiceOrder[]>(SEED_ORDERS);
  const [shop, setShop] = useState<ShopProfile>(DEFAULT_SHOP);
  const [nextNumber, setNextNumber] = useState<number>(1005);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const savedOrders = localStorage.getItem(STORAGE_KEYS.orders);
      const savedShop = localStorage.getItem(STORAGE_KEYS.shop);
      const savedNext = localStorage.getItem(STORAGE_KEYS.nextNumber);

      if (savedOrders) {
        const parsed = JSON.parse(savedOrders) as ServiceOrder[];
        if (Array.isArray(parsed)) {
          setOrders(parsed);
        }
      }
      if (savedShop) {
        const parsedShop = JSON.parse(savedShop) as ShopProfile;
        if (parsedShop && parsedShop.name) {
          setShop({ ...DEFAULT_SHOP, ...parsedShop });
        }
      }
      if (savedNext) {
        const parsedNext = Number(savedNext);
        if (!Number.isNaN(parsedNext) && parsedNext > 0) {
          setNextNumber(parsedNext);
        }
      }
    } catch {
      // Fallback to seed data on storage error
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {
      // ignore quota errors
    }
  }, [orders, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.shop, JSON.stringify(shop));
    } catch {
      // ignore quota errors
    }
  }, [shop, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.nextNumber, String(nextNumber));
    } catch {
      // ignore quota errors
    }
  }, [nextNumber, hydrated]);

  function syncOrderInBackground(order: ServiceOrder, currentShop: ShopProfile) {
    void publishSharedOrder(order, currentShop).then((res) => {
      if (!res?.code) return;
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                shareCode: res.code,
                ownerToken: res.ownerToken || o.ownerToken,
                warrantySeal: res.warrantySeal || o.warrantySeal,
              }
            : o
        )
      );
    });
  }

  function generateInternalId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `os-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function createOrder(input: NewOrderInput): ServiceOrder {
    const nowIso = new Date().toISOString();
    const num = nextNumber;
    const newOrder: ServiceOrder = {
      ...input,
      id: generateInternalId(),
      number: num,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setOrders((prev) => [newOrder, ...prev]);
    setNextNumber((prev) => prev + 1);
    syncOrderInBackground(newOrder, shop);
    return newOrder;
  }

  function updateOrder(id: string, input: Partial<NewOrderInput>) {
    const nowIso = new Date().toISOString();
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== id) return order;
        const updated: ServiceOrder = {
          ...order,
          ...input,
          updatedAt: nowIso,
        };
        if (updated.shareCode && updated.ownerToken) {
          syncOrderInBackground(updated, shop);
        }
        return updated;
      })
    );
  }

  function updateOrderStatus(id: string, status: OrderStatus) {
    updateOrder(id, { status });
  }

  function toggleOrderPaid(id: string, paymentMethod?: string) {
    const nowIso = new Date().toISOString();
    setOrders((prev) =>
      prev.map((order) => {
        if (order.id !== id) return order;
        const nextPaid = !order.paid;
        const updated: ServiceOrder = {
          ...order,
          paid: nextPaid,
          paymentMethod: nextPaid
            ? paymentMethod || order.paymentMethod || "PIX"
            : undefined,
          updatedAt: nowIso,
        };
        if (updated.shareCode && updated.ownerToken) {
          syncOrderInBackground(updated, shop);
        }
        return updated;
      })
    );
  }

  function deleteOrder(id: string) {
    setOrders((prev) => prev.filter((order) => order.id !== id));
  }

  function getOrderById(idOrCode: string) {
    const target = idOrCode.toLowerCase();
    return orders.find(
      (order) =>
        order.id.toLowerCase() === target ||
        order.shareCode?.toLowerCase() === target
    );
  }

  async function ensureShareUrl(order: ServiceOrder): Promise<string> {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const res = await publishSharedOrder(order, shop);

    if (res?.code) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                shareCode: res.code,
                ownerToken: res.ownerToken || o.ownerToken,
                warrantySeal: res.warrantySeal || o.warrantySeal,
              }
            : o
        )
      );
      return buildShortShareUrl(origin, res.code);
    }

    return order.shareCode ? buildShortShareUrl(origin, order.shareCode) : "";
  }

  function updateShop(profile: ShopProfile) {
    setShop(profile);
  }

  function resetDemoData() {
    setOrders(SEED_ORDERS);
    setShop(DEFAULT_SHOP);
    setNextNumber(1005);
    try {
      localStorage.removeItem(STORAGE_KEYS.orders);
      localStorage.removeItem(STORAGE_KEYS.shop);
      localStorage.removeItem(STORAGE_KEYS.nextNumber);
    } catch {
      // ignore
    }
  }

  return (
    <OSContext.Provider
      value={{
        orders,
        shop,
        hydrated,
        createOrder,
        updateOrder,
        updateOrderStatus,
        toggleOrderPaid,
        deleteOrder,
        getOrderById,
        ensureShareUrl,
        updateShop,
        resetDemoData,
      }}
    >
      {children}
    </OSContext.Provider>
  );
}

export function useOS() {
  const ctx = useContext(OSContext);
  if (!ctx) {
    throw new Error("useOS must be used within OSProvider");
  }
  return ctx;
}
