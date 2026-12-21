export type NdrReasonCode =
  | "CUSTOMER_NOT_REACHABLE"
  | "ADDRESS_ISSUE"
  | "NOT_ORDERED"
  | "COD_NOT_READY"
  | "REFUSED";

export type DeliverySlot = "morning" | "afternoon" | "evening";

export interface NdrCustomer {
  name: string;
  phone: string;
  preferred_language: string | null;
}

export interface NdrAddress {
  line1: string;
  city: string;
  pincode: string;
  landmark?: string;
}

export interface NdrItem {
  sku: string;
  name: string;
  qty: number;
}

export interface NdrEvent {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: NdrReasonCode | string;
  courier_remark: string;
  attempt_no: number;
  attempted_at: string;
  payment_mode: string;
  cod_amount: number;
  customer: NdrCustomer;
  address: NdrAddress;
  items: NdrItem[];
  status?: "open" | "closed";
}

export interface NdrListResponse {
  items?: NdrEvent[];
  data?: NdrEvent[];
  ndrs?: NdrEvent[];
  page: number;
  per_page: number;
  next_page: number | null;
}

export interface PincodeResponse {
  pincode: string;
  serviceable: boolean;
  city?: string;
  state?: string;
}

export interface ReattemptPayload {
  date: string; // YYYY-MM-DD (today to +3 days IST, not Sunday)
  slot: DeliverySlot;
  note?: string;
}

export interface AddressUpdatePayload {
  line1: string;
  landmark: string;
  city: string;
  pincode: string;
}

export interface PaymentModePayload {
  mode: "prepaid";
}

export interface RtoPayload {
  reason: string;
}
