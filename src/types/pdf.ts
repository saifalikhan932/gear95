export type SuperAppPillarId =
  | 'all'
  | 'pdf-office'
  | 'student'
  | 'dukaan-csc'
  | 'photo-studio';

export type ToolCategory =
  | 'student-exam'
  | 'mp-online-csc'
  | 'shop-business'
  | 'forms-legal'
  | 'office-pdf-core';

export type CoreToolSubGroup =
  | 'edit-sign'
  | 'convert-from'
  | 'convert-to'
  | 'organize'
  | 'security';

export type ToolId =
  | 'edit-pdf'
  | 'sign-pdf'
  | 'annotate-pdf'
  | 'watermark-pdf'
  | 'page-numbers'
  | 'crop-pdf'
  | 'pdf-to-word'
  | 'pdf-to-jpg'
  | 'pdf-to-png'
  | 'pdf-to-excel'
  | 'pdf-to-text'
  | 'word-to-pdf'
  | 'jpg-to-pdf'
  | 'png-to-pdf'
  | 'html-to-pdf'
  | 'merge-pdf'
  | 'split-pdf'
  | 'compress-pdf'
  | 'delete-pages'
  | 'extract-pages'
  | 'rotate-pdf'
  | 'rearrange-pages'
  | 'protect-pdf'
  | 'unlock-pdf'
  | 'redact-pdf'
  | 'scan-pdf'
  | 'ocr-pdf'
  | 'id-card-print'
  | 'exam-resizer'
  | 'clean-scan'
  | 'exam-dop-photo'
  | 'passport-photo-sheet'
  | 'question-paper-cert'
  | 'handwriting-to-text'
  | 'booklet-index-maker'
  | 'shop-invoice-bill'
  | 'visiting-card-qr'
  | 'gov-card-a4-print'
  | 'emi-byaj-salary'
  | 'fee-receipt-student-id'
  | 'batch-watermark-stamp'
  | 'resume-biodata-maker'
  | 'letter-application-maker'
  | 'hra-rent-receipt'
  | 'vehicle-sale-agreement'
  | 'document-restorer'
  | 'mpesb-vyapam-template'
  | 'edistrict-bundle-formatter'
  | 'samagra-ration-card'
  | 'thermal-duplex-helper'
  | 'ecommerce-label-cropper'
  | 'masked-aadhaar-pan'
  | 'cheque-dd-aligner'
  | 'pocket-cheat-practical'
  | 'name-mismatch-affidavit'
  | 'bulk-photo-grid-a4'
  | 'landlord-noc-pack'
  | 'municipal-vital-pack'
  | 'bank-kyc-dbt-form'
  | 'family-doc-card'
  | 'word-docx-editor'
  | 'excel-xlsx-editor'
  | 'pptx-slide-editor'
  | 'photo-bg-remover'
  | 'attendance-predictor'
  | 'cgpa-timetable'
  | 'profit-quotation'
  | 'excel-data-charts'
  | 'qr-barcode-studio'
  | 'privacy-blur-exif'
  | 'collage-invite-thumb'
  | 'text-diff-checker';

export interface ToolDefinition {
  id: ToolId;
  name: string;
  shortDesc: string;
  category: ToolCategory;
  categoryLabel: string;
  coreGroup?: CoreToolSubGroup;
  accentBg: string;
  accentText: string;
  iconName: string;
  opensEditor?: boolean;
  initialEditorTab?: EditorTab;
  initialEditorMode?: EditorToolMode;
  acceptedFiles: string;
  multiple?: boolean;
  badge?: string;
}

export type EditorTab = 'edit' | 'annotate' | 'insert' | 'page' | 'security';

export type EditorToolMode =
  | 'select'
  | 'edit-text'
  | 'add-text'
  | 'image'
  | 'signature'
  | 'draw'
  | 'highlight'
  | 'rect'
  | 'circle'
  | 'line'
  | 'whiteout'
  | 'redact'
  | 'crop'
  | 'replace-image'
  | 'stamps';

export interface DetectedImageFrame {
  id: string;
  pageIndex: number;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

export type PdfStandardFont = 'helvetica' | 'times' | 'courier';

export type PdfFontWeight = 400 | 500 | 700;

export interface DetectedCharBox {
  c: string;
  ox: number;
  oy: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface DetectedParagraphLine {
  str: string;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  fontSizePts: number;
  fontFamily: PdfStandardFont;
  fontWeight?: PdfFontWeight;
  isBold: boolean;
  isItalic: boolean;
  textColor: string;
  baselineOffsetRatio: number;
  mupdfFontName?: string;
  dirX?: number;
  dirY?: number;
  baselineOriginX?: number;
  baselineOriginY?: number;
  charBoxes?: DetectedCharBox[];
}

export interface DetectedTextSpan {
  id: string;
  pageIndex: number; // 0-based page index in original pdf
  str: string;
  /** Normalized coordinates [0..1] relative to rendered uncropped page width & height (top-left origin) */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  /** Original PDF font size in points */
  fontSizePts: number;
  fontFamily: PdfStandardFont;
  fontWeight?: PdfFontWeight;
  isBold: boolean;
  isItalic: boolean;
  textColor: string;
  bgColor: string;
  baselineOffsetRatio: number;
  letterSpacingEm?: number;
  lineHeightRatio?: number;
  /** True only for raster Auto-OCR fallback spans (zero native PDF text operators) */
  isOcrSpan?: boolean;
  /** MuPDF font metadata & per-char exact C++ coordinates for content-stream rewriting */
  mupdfFontName?: string;
  dirX?: number;
  dirY?: number;
  baselineOriginX?: number;
  baselineOriginY?: number;
  charBoxes?: DetectedCharBox[];
  /** Multi-line paragraph block metadata (e.g. Aadhaar English/Hindi Address columns) */
  isParagraph?: boolean;
  maxWidthPts?: number;
  lineHeightPts?: number;
  paragraphLines?: DetectedParagraphLine[];
}

export interface TextEditPatch {
  id: string;
  spanId: string;
  pageIndex: number;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  originalText: string;
  newText: string;
  fontSizePts: number;
  fontFamily: PdfStandardFont;
  fontWeight?: PdfFontWeight;
  isBold: boolean;
  isItalic: boolean;
  textColor: string;
  bgColor: string;
  baselineOffsetRatio?: number;
  letterSpacingEm?: number;
  lineHeightRatio?: number;
  deleted: boolean;
  styleChanged?: boolean;
  isOcrSpan?: boolean;
  mupdfFontName?: string;
  dirX?: number;
  dirY?: number;
  baselineOriginX?: number;
  baselineOriginY?: number;
  charBoxes?: DetectedCharBox[];
  isParagraph?: boolean;
  maxWidthPts?: number;
  lineHeightPts?: number;
  paragraphLines?: DetectedParagraphLine[];
}

export interface EditorObject {
  id: string;
  type: 'text' | 'image' | 'draw' | 'highlight' | 'rect' | 'circle' | 'line' | 'whiteout' | 'redact';
  pageIndex: number;
  /** Normalized [0..1] top-left bounding box */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  // Text properties
  text?: string;
  fontSizePts?: number;
  fontFamily?: PdfStandardFont;
  fontWeight?: PdfFontWeight;
  isBold?: boolean;
  isItalic?: boolean;
  color?: string;
  fillColor?: string;
  strokeWidth?: number;
  opacity?: number;
  // Image/Signature dataURL
  imageDataUrl?: string;
  isSignature?: boolean;
  // Freehand points normalized [0..1] relative to page
  points?: Array<{ x: number; y: number }>;
  // Line endpoints normalized [0..1]
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

export interface CropRect {
  top: number; // normalized 0..0.45
  right: number;
  bottom: number;
  left: number;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  fontSize: number;
  color: string;
  opacity: number;
  rotation: number;
}

export interface PageNumberConfig {
  enabled: boolean;
  position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right';
  startFrom: number;
  format: 'number' | 'page-of-total';
  fontSize: number;
  color: string;
}

export interface EditorPageState {
  id: string;
  originalPageIndex: number; // 0-based index in loaded pdfBytes
  rotationDelta: number; // 0, 90, 180, 270
  crop?: CropRect;
}

export interface EditorSnapshot {
  pages: EditorPageState[];
  textPatches: Record<string, TextEditPatch>;
  objects: EditorObject[];
  watermark: WatermarkConfig;
  pageNumbers: PageNumberConfig;
}
