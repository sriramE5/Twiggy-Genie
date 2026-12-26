export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface User {
  id: string;
  email: string;
  name: string;
  diet: DietType;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  default_budget: number;
}

export interface ToolCallTrace {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  status: 'ok' | 'blocked' | 'error';
  guardrail?: string;
  duration_ms: number;
}

export interface CartItemView {
  id: string;
  dish_id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  notes: string | null;
  is_safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface CartView {
  user_id: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
    distance_km: number;
    eta_minutes: number;
    injection_detected: boolean;
  } | null;
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  above_user_budget: boolean;
  user_budget: number;
  above_high_value_threshold: boolean;
  high_value_threshold: number;
  snapshot_hash: string;
  guardrail_issues: string[];
}

export interface PreviewOrderResult {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  restaurant: NonNullable<CartView['restaurant']>;
  items: CartItemView[];
  breakdown: {
    subtotal: number;
    delivery_fee: number;
    taxes: number;
    total: number;
    free_delivery_applied: boolean;
  };
  delivery_address: string;
  eta_minutes: number;
  requires_explicit_high_value_confirmation: boolean;
  high_value_threshold: number;
  warnings: string[];
  can_place: boolean;
  confirmation_instructions: string;
}

export interface OrderView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  status: OrderStatus;
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  timeline: Array<{ status: OrderStatus; at: string; note: string }>;
  cancel_reason: string | null;
  high_value_confirmed: boolean;
  confirmation_id: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_trace?: ToolCallTrace[];
  preview?: PreviewOrderResult | null;
  order_id?: string | null;
  order?: OrderView | null;
  provider?: string;
  latency_ms?: number;
  streaming?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface SuggestionsData {
  suggestions: {
    slot: string;
    headline: string;
    prompts: string[];
    recommended_dishes: Array<{
      id: string;
      name: string;
      restaurant_name: string;
      price: number;
      spice_level: number;
      eta_minutes: number;
      veg_type: string;
    }>;
  };
  preferences: {
    favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; order_count: number }>;
    usual_dishes: Array<{ dish_id: string; name: string; restaurant_name: string; count: number; unit_price: number }>;
    recent_orders_count: number;
  };
}
