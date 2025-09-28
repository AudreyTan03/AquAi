import os
import numpy as np
import pandas as pd
from supabase import create_client, Client
from sklearn.preprocessing import MinMaxScaler
import joblib
from dotenv import load_dotenv
from constants import *

load_dotenv()
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("❌ SUPABASE_URL or SUPABASE_KEY not set in .env!")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

def load_data():
    response = supabase.table(SUPABASE_TABLE).select("*").execute()
    if not response.data:
        raise ValueError("No data retrieved from Supabase!")

    df = pd.DataFrame(response.data)

    df = df.fillna(0)

    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df = df.sort_values('timestamp').reset_index(drop=True)

    keep_cols = ['timestamp', 'temperature_probe', 'ph', 'ammonia', 'water_level']
    df = df[keep_cols]

    return df

def preprocess():
    df = load_data()

    features = ['temperature_probe', 'ph', 'ammonia', 'water_level']
    X_raw = df[features].astype(float).values

    scaler_X = MinMaxScaler()
    X_scaled = scaler_X.fit_transform(X_raw)

    os.makedirs(SCALER_DIR, exist_ok=True)
    joblib.dump(scaler_X, os.path.join(SCALER_DIR, "scaler_X.pkl"))

    X_seq, y_seq = [], []
    for i in range(len(X_scaled) - SEQ_LEN):
        X_seq.append(X_scaled[i:i+SEQ_LEN])
        y_seq.append(X_scaled[i+SEQ_LEN]) 

    X_seq = np.array(X_seq, dtype=float)
    y_seq = np.array(y_seq, dtype=float)

    return X_seq, y_seq, scaler_X, df


if __name__ == "__main__":
    X, y, scaler, df = preprocess()
    print(f"✅ Preprocessed: {X.shape[0]} sequences, {X.shape[1]} timesteps, {X.shape[2]} features")
    print(f"✅ Scaler saved to {os.path.join(SCALER_DIR, 'scaler_X.pkl')}")
    print(df.head())
