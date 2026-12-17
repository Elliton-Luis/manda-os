"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { OrderStatus, ServiceOrder, ShopProfile } from "@/types/os";
import { DEFAULT_SHOP, SEED_ORDERS } from "@/lib/seed";
import { DEMO_NICHES, DemoNicheKey } from "@/lib/demo-seeds";
import { buildShortShareUrl, publishSharedOrder } from "@/lib/share";
import { applyFontSize, getSavedFontSize } from "@/lib/font-size";

const STORAGE_KEYS = {
  orders: "os-facil:v1:orders",
  shop: "os-facil:v1:shop",
  nextNumber: "os-facil:v1:nextNumber",
};

export type NewOrderInput = Omit<
  ServiceOrder,
  "id" | "number" | "createdAt" | "updatedAt"
>;

export interface AuthUser {
  id: string;
  email: string;
}

interface OSContextValue {
  orders: ServiceOrder[];
  shop: ShopProfile;
  hydrated: boolean;
  dbConfigured: boolean;
  demoEnabled: boolean;
  pendingApproval: boolean;
  user: AuthUser | null;
  needsAuth: boolean;
  createOrder: (input: NewOrderInput) => Promise<ServiceOrder>;
  updateOrder: (id: string, input: Partial<NewOrderInput>) => Promise<void>;
  updateOrderStatus: (id: string, status: OrderStatus) => Promise<void>;
  toggleOrderPaid: (id: string, paymentMethod?: string) => Promise<void>;
  deleteOrder: (id: string) => Promise<void>;
  getOrderById: (idOrCode: string) => ServiceOrder | undefined;
  ensureShareUrl: (order: ServiceOrder) => Promise<string>;
  updateShop: (profile: ShopProfile) => Promise<void>;
  refreshSession: () => Promise<void>;
  loadLocalDemoNiche: (niche: DemoNicheKey) => void;
  logout: () => Promise<void>;
  resetDemoData: () => void;
}

const OSContext = createContext<OSContextValue | null>(null);

export function OSProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<ServiceOrder[]>(SEED_ORDERS);
  const [shop, setShop] = useState<ShopProfile>(DEFAULT_SHOP);
  const [nextNumber, setNextNumber] = useState<number>(1005);
  const [hydrated, setHydrated] = useState(false);
  const [dbConfigured, setDbConfigured] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  const isCloudMode = dbConfigured && Boolean(user);
  const needsAuth = hydrated && dbConfigured && !user;

  const loadLocalData = useCallback(() => {
    try {
      const savedOrders = localStorage.getItem(STORAGE_KEYS.orders);
      const savedShop = localStorage.getItem(STORAGE_KEYS.shop);
      const savedNext = localStorage.getItem(STORAGE_KEYS.nextNumber);

      if (savedOrders) {
        const parsed = JSON.parse(savedOrders) as ServiceOrder[];
        if (Array.isArray(parsed)) setOrders(parsed);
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
      // Fallback to seed data
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        loadLocalData();
        setHydrated(true);
        return;
      }

      const data = (await res.json()) as {
        dbConfigured: boolean;
        demoEnabled?: boolean;
        pendingApproval?: boolean;
        user: AuthUser | null;
        shop: ShopProfile | null;
      };

      setDbConfigured(Boolean(data.dbConfigured));
      setDemoEnabled(Boolean(data.demoEnabled));
      setPendingApproval(Boolean(data.pendingApproval));
      setUser(data.user ?? null);

      if (data.dbConfigured && data.user) {
        if (data.shop) setShop({ ...DEFAULT_SHOP, ...data.shop });
        const ordersRes = await fetch("/api/orders", { cache: "no-store" });
        if (ordersRes.ok) {
          const ordersData = (await ordersRes.json()) as {
            orders: ServiceOrder[];
          };
          setOrders(ordersData.orders || []);
        } else {
          setOrders([]);
        }
      } else if (!data.dbConfigured) {
        loadLocalData();
      } else {
        // Turso configurado mas não logado
        setOrders([]);
      }
    } catch {
      loadLocalData();
    } finally {
      setHydrated(true);
    }
  }, [loadLocalData]);

  useEffect(() => {
    applyFontSize(getSavedFontSize(), false);
    void refreshSession();
  }, [refreshSession]);

  // Bloqueio global: quem está aguardando aprovação só pode ficar na sala de espera /aguardando
  useEffect(() => {
    if (!hydrated || !pendingApproval) return;
    const path = window.location.pathname;
    if (
      path !== "/aguardando" &&
      !path.startsWith("/os/") &&
      !path.startsWith("/verificar/") &&
      !path.startsWith("/admin")
    ) {
      window.location.replace("/aguardando");
    }
  }, [hydrated, pendingApproval]);

  // Persiste no localStorage apenas no modo local (sem Turso)
  useEffect(() => {
    if (!hydrated || dbConfigured) return;
    try {
      localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {
      // ignore
    }
  }, [orders, hydrated, dbConfigured]);

  useEffect(() => {
    if (!hydrated || dbConfigured) return;
    try {
      localStorage.setItem(STORAGE_KEYS.shop, JSON.stringify(shop));
    } catch {
      // ignore
    }
  }, [shop, hydrated, dbConfigured]);

  useEffect(() => {
    if (!hydrated || dbConfigured) return;
    try {
      localStorage.setItem(STORAGE_KEYS.nextNumber, String(nextNumber));
    } catch {
      // ignore
    }
  }, [nextNumber, hydrated, dbConfigured]);

  function syncLocalOrderInBackground(
    order: ServiceOrder,
    currentShop: ShopProfile
  ) {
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
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return crypto.randomUUID();
    }
    return `os-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  async function createOrder(input: NewOrderInput): Promise<ServiceOrder> {
    if (isCloudMode) {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Erro ao criar ordem.");
      }
      const data = (await res.json()) as { order: ServiceOrder };
      setOrders((prev) => [data.order, ...prev]);
      return data.order;
    }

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
    syncLocalOrderInBackground(newOrder, shop);
    return newOrder;
  }

  async function updateOrder(id: string, input: Partial<NewOrderInput>) {
    if (isCloudMode) {
      const res = await fetch(`/api/orders/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (res.ok) {
        const data = (await res.json()) as { order: ServiceOrder };
        setOrders((prev) => prev.map((o) => (o.id === id ? data.order : o)));
      }
      return;
    }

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
          syncLocalOrderInBackground(updated, shop);
        }
        return updated;
      })
    );
  }

  async function updateOrderStatus(id: string, status: OrderStatus) {
    await updateOrder(id, { status });
  }

  async function toggleOrderPaid(id: string, paymentMethod?: string) {
    const target = orders.find((o) => o.id === id);
    if (!target) return;
    const nextPaid = !target.paid;
    await updateOrder(id, {
      paid: nextPaid,
      paymentMethod: nextPaid
        ? paymentMethod || target.paymentMethod || "PIX"
        : undefined,
    });
  }

  async function deleteOrder(id: string) {
    if (isCloudMode) {
      await fetch(`/api/orders/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    }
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
    if (isCloudMode && order.shareCode) {
      return buildShortShareUrl(origin, order.shareCode);
    }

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

  async function updateShop(profile: ShopProfile) {
    if (isCloudMode) {
      const res = await fetch("/api/shop", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (res.ok) {
        const data = (await res.json()) as { shop: ShopProfile };
        setShop(data.shop);
        return;
      }
    }
    setShop(profile);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setOrders([]);
  }

  function loadLocalDemoNiche(niche: DemoNicheKey) {
    if (isCloudMode) return;
    const seed = DEMO_NICHES[niche];
    const seededOrders: ServiceOrder[] = seed.orders.map((item) => ({
      ...item,
      id: generateInternalId(),
    }));
    setShop(seed.shop);
    setOrders(seededOrders);
    setNextNumber(1005);
  }

  function resetDemoData() {
    if (isCloudMode) return;
    setOrders(SEED_ORDERS);
    setShop(DEFAULT_SHOP);
    setNextNumber(1001);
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
        dbConfigured,
        demoEnabled,
        pendingApproval,
        user,
        needsAuth,
        createOrder,
        updateOrder,
        updateOrderStatus,
        toggleOrderPaid,
        deleteOrder,
        getOrderById,
        ensureShareUrl,
        updateShop,
        refreshSession,
        loadLocalDemoNiche,
        logout,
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
