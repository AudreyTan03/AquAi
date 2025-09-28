# AI/predict_api.py
import os
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
from tensorflow.keras.models import load_model
import joblib
from datetime import datetime, timezone
from constants import *
from dotenv import load_dotenv
import os

load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), ".env"))

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("SUPABASE_URL or SUPABASE_KEY not set!")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

model = load_model(os.path.join(MODEL_DIR, "lstm_water_model.keras"))
scaler_X = joblib.load(os.path.join(SCALER_DIR, "scaler_X.pkl"))

app = FastAPI()

class SensorLog(BaseModel):
    id: int = None
    timestamp: str = None
    temperature_probe: float = 0.0
    ph: float = 0.0
    ammonia: float = 0.0
    water_level: float = 0.0

def get_last_sequence_by_id():
    sel_cols = "id,timestamp,temperature_probe,ph,ammonia,water_level"
    response = supabase.table(SUPABASE_TABLE).select(sel_cols).order("id", desc=True).limit(SEQ_LEN).execute()
    if not response.data or len(response.data) < SEQ_LEN:
        raise ValueError("Not enough data in Supabase!")

    df = pd.DataFrame(response.data).fillna(0)
    df['timestamp'] = pd.to_datetime(df['timestamp'], errors='coerce')
    df = df.sort_values("id").reset_index(drop=True)

    features = ['temperature_probe', 'ph', 'ammonia', 'water_level']
    X_scaled = scaler_X.transform(df[features].astype(float).values)

    last_id = int(df['id'].iloc[-1])
    last_ts = df['timestamp'].iloc[-1]
    return X_scaled.reshape(1, SEQ_LEN, len(features)), last_ts, last_id

@app.post("/predict")
def predict(sensor_log: SensorLog):
    try:
        X_last, last_ts, last_id = get_last_sequence_by_id()
        pred_scaled = model.predict(X_last)
        pred = scaler_X.inverse_transform(np.atleast_2d(pred_scaled[0]))[0]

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

        supabase.table(SUPABASE_PRED_TABLE).insert(result).execute()
        return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
