import os
import numpy as np
import pandas as pd
from supabase import create_client, Client
from tensorflow.keras.models import load_model
import joblib
from dotenv import load_dotenv
from datetime import datetime, timezone
from constants import *

load_dotenv()
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("❌ SUPABASE_URL or SUPABASE_KEY not set in .env!")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

model_path = os.path.join(MODEL_DIR, "lstm_water_model.keras")
scaler_path = os.path.join(SCALER_DIR, "scaler_X.pkl")
model = load_model(model_path)
scaler_X = joblib.load(scaler_path)

def get_last_sequence_by_id():
    sel_cols = "id,timestamp,temperature_probe,ph,ammonia,water_level"
    response = (
        supabase.table(SUPABASE_TABLE)
        .select(sel_cols)
        .order("id", desc=True)
        .limit(SEQ_LEN)
        .execute()
    )
    if not response.data or len(response.data) < SEQ_LEN:
        raise ValueError("❌ Not enough data in Supabase to create a sequence!")

    df = pd.DataFrame(response.data)
    df = df.fillna(0)
    df['timestamp'] = pd.to_datetime(df['timestamp'], errors='coerce')
    df = df.sort_values("id").reset_index(drop=True)

    features = ['temperature_probe', 'ph', 'ammonia', 'water_level']
    X_raw = df[features].astype(float).values
    X_scaled = scaler_X.transform(X_raw)

    last_id = int(df['id'].iloc[-1])
    last_ts = df['timestamp'].iloc[-1]

    return X_scaled.reshape(1, SEQ_LEN, len(features)), last_ts, last_id

def predict_and_upload():
    X_last, last_ts, last_id = get_last_sequence_by_id()
    pred_scaled = model.predict(X_last)
    pred_scaled_row = np.atleast_2d(pred_scaled[0])
    pred = scaler_X.inverse_transform(pred_scaled_row)[0]

    result = {
        "predicted_temperature_probe": float(pred[0]),
        "predicted_ph": float(pred[1]),
        "predicted_ammonia": float(pred[2]),
        "predicted_water_level": float(pred[3]),
        "based_on_timestamp": str(last_ts) if pd.notna(last_ts) else None,
        "based_on_id": last_id,
        "predicted_at": datetime.now(timezone.utc).isoformat(),
        "model_version": "lstm_v1"
    }

    print("Uploading prediction (based_on_id={}):".format(last_id), result)
    supabase.table(SUPABASE_PRED_TABLE).insert(result).execute()
    print("Prediction uploaded.")

if __name__ == "__main__":
    predict_and_upload()
