import type { Detection } from '../supabase/functions/identify-report/detection';

export type Identification = {
  report_id: string;
  status: 'processing' | 'detected' | 'not_detected' | 'failed';
  model_id: string | null;
  confidence_threshold: number | null;
  image_width: number | null;
  image_height: number | null;
  detections: Detection[];
  error_message: string | null;
  updated_at: string;
};
