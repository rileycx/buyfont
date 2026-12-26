// Only the properties in this report cross from the document into the UI.
export interface StyleHint {
  family: string;
  style: string;
  axes?: Record<string, number>;
}
export interface TypeReport {
  faces: StyleHint[];
  textLayers: number;
  range: boolean;
  partial: boolean;
  missing: boolean;
}
