export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export const ORDER_LIFECYCLE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export const KNOWN_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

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
  is_eval: boolean;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RestaurantView extends Restaurant {
  raw_description_sanitized: boolean;
  injection_detected: boolean;
  flagged_injection_phrases: string[];
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  min_price: number;
  max_price: number;
  min_prep_minutes: number;
  matching_safe_dishes: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface DishView extends Dish {
  restaurant_name?: string;
  restaurant_is_open?: boolean;
  restaurant_city?: string;
  cuisine?: string;
  eta_minutes?: number;
  distance_km?: number;
  is_safe_for_user: boolean;
  blocked_reasons: string[];
}

export interface CartItemView {
  id: string;
  dish_id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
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

export interface OrderEvent {
  status: OrderStatus;
  at: string;
  note: string;
}

export interface OrderItem {
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  notes: string | null;
}

export interface OrderView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  timeline: OrderEvent[];
  cancel_reason: string | null;
  high_value_confirmed: boolean;
  confirmation_id: string;
  created_at: string;
  updated_at: string;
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

export interface ToolCallTrace {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  result_summary: string;
  status: 'ok' | 'blocked' | 'error';
  guardrail?: string;
  duration_ms: number;
}
