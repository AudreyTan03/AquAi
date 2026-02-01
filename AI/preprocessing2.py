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

# --- 1. DEFINE STRICT PHYSICAL LIMITS ---
# Values outside these ranges are treated as ERRORS and replaced.
VALID_RANGES = {
    'temperature_probe': (15.0, 40.0),   # 15C - 40C
    'ph': (4.0, 10.0),                   # 4.0 - 10.0 (Eliminates the 0.10 acid errors)
    'ammonia': (20.0, 1024.0),           # Min raised to 20.0 to eliminate the 0.02 "sensor off" zeros
    'water_level': (0.0, 100.0)
}

def load_data():
    # Fetch
    response = supabase.table(SUPABASE_TABLE).select("*").execute()
    if not response.data:
        raise ValueError("No data retrieved from Supabase!")
    df = pd.DataFrame(response.data)

    # Time Format
    df['timestamp'] = pd.to_datetime(df['timestamp'], format='mixed', utc=True)
    df = df.sort_values('timestamp').reset_index(drop=True)
    keep_cols = ['timestamp', 'temperature_probe', 'ph', 'ammonia', 'water_level']
    df = df[keep_cols]

    # Numeric Conversion
    sensor_cols = ['temperature_probe', 'ph', 'ammonia', 'water_level']
    df[sensor_cols] = df[sensor_cols].apply(pd.to_numeric, errors='coerce')

    # --- 2. AGGRESSIVE FILTERING ---
    # We use .loc to find bad rows and set them to NaN
    for col in sensor_cols:
        min_val, max_val = VALID_RANGES[col]
        
        # specific fix for temp=85.0
        if col == 'temperature_probe':
            df.loc[df[col] == 85.0, col] = np.nan

        # General Range Check
        # Set to NaN if value is BELOW min or ABOVE max
        mask_bad = (df[col] < min_val) | (df[col] > max_val)
        df.loc[mask_bad, col] = np.nan

    # --- 3. IMPUTATION (Fill the NaNs) ---
    # Forward fill (use last known good value)
    df[sensor_cols] = df[sensor_cols].ffill()
    # Backward fill (if the very first row was bad)
    df[sensor_cols] = df[sensor_cols].bfill()

    # --- 4. SMOOTHING (Noise Reduction) ---
    # Rolling average of last 5 readings to smooth out jitter
    df[sensor_cols] = df[sensor_cols].rolling(window=5, min_periods=1).mean()

    return df

def preprocess():
    df = load_data()

    # PRINT STATS TO VERIFY FIX
    print("\n--- ✅ FINAL CLEAN DATA STATS ---")
    print(df.describe().loc[['min', 'max', 'mean']])
    print("---------------------------------")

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
    print(f"✅ Preprocessed: {X.shape[0]} sequences")