import pandas as pd
import firebase_admin
from firebase_admin import credentials, db
import os
from dotenv import load_dotenv
from datetime import datetime
import time
import numpy as np
import joblib
from tensorflow.keras.models import load_model
from tensorflow.keras.metrics import MeanSquaredError

load_dotenv()
FIREBASE_KEY = os.getenv("FIREBASE_KEY")
DATABASE_URL = os.getenv("DATABASE_URL")

if not FIREBASE_KEY or not DATABASE_URL:
    raise ValueError("FIREBASE_KEY or DATABASE_URL not set in .env file!")

cred = credentials.Certificate(FIREBASE_KEY)
if not firebase_admin._apps:
    firebase_admin.initialize_app(cred, {'databaseURL': DATABASE_URL})

root_ref = db.reference()

CSV_FILE = "test_pond_iot_2023.csv"
PROGRESS_FILE = "upload_progress.txt"

MODEL_PATH = "lstm_water_quality_model.h5"
SCALER_X_PATH = "scaler_X.save"
SCALER_Y_WATER_PATH = "scaler_y_water.save"
SCALER_KANG_PATH = "scaler_kang.save"
SCALER_TIL_PATH = "scaler_til.save"

SEQ_LEN = 30  # must match training

# Load model and scalers once at startup
print("Loading LSTM model and scalers...")
model = load_model(
    MODEL_PATH,
    compile=False,
    custom_objects={'mse': MeanSquaredError, 'keras.metrics.mse': MeanSquaredError}
)
scaler_X = joblib.load(SCALER_X_PATH)
scaler_y_water = joblib.load(SCALER_Y_WATER_PATH)
scaler_kang = joblib.load(SCALER_KANG_PATH)
scaler_til = joblib.load(SCALER_TIL_PATH)
print("Model and scalers loaded.")

firebase_cols = [
    "id",
    "water_pH",
    "TDS",
    "water_temp",
    "kangkong_size",
    "tilapia_size",
    "water_change_flag",
    "kangkong_harvest_flag",
    "tilapia_harvest_flag"
]

def format_datetime_key(dt):
    if isinstance(dt, str):
        try:
            dt_obj = pd.to_datetime(dt)
        except Exception:
            return dt.replace(" ", "_").replace(":", "-")
    else:
        dt_obj = dt
    return dt_obj.strftime("%Y-%m-%d_%H-%M-%S")

def safe_float(val, default=0.0):
    try:
        if val is None:
            return default
        return float(val)
    except (ValueError, TypeError):
        return default

def safe_int(val, default=0):
    try:
        if val is None:
            return default
        return int(val)
    except (ValueError, TypeError):
        return default

def get_last_uploaded_index():
    if os.path.exists(PROGRESS_FILE):
        with open(PROGRESS_FILE, "r") as f:
            try:
                return int(f.read())
            except:
                return -1
    return -1

def save_last_uploaded_index(idx):
    with open(PROGRESS_FILE, "w") as f:
        f.write(str(idx))

def upload_next_row():
    df = pd.read_csv(CSV_FILE)
    df = df.where(pd.notnull(df), None)

    last_idx = get_last_uploaded_index()
    next_idx = last_idx + 1

    if next_idx >= len(df):
        print("All rows uploaded. Restarting from beginning.")
        next_idx = 0

    row = df.iloc[next_idx]
    now_key = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")  # Use current time as key

    data_dict = {
        "id": str(row["id"]) if row["id"] is not None else "",
        "water_pH": float(safe_float(row["water_pH"])),
        "TDS": float(safe_float(row["TDS"])),
        "water_temp": float(safe_float(row["water_temp"])),
        "kangkong_size": float(safe_float(row["kangkong_size"])),
        "tilapia_size": float(safe_float(row["tilapia_size"])),
        "water_change_flag": int(safe_int(row["water_change_flag"])),
        "kangkong_harvest_flag": int(safe_int(row["kangkong_harvest_flag"])),
        "tilapia_harvest_flag": int(safe_int(row["tilapia_harvest_flag"])),
    }

    try:
        root_ref.child("water_data").child(now_key).set(data_dict)
        print(f"Uploaded row {next_idx + 1}/{len(df)} at water_data/{now_key}")
        save_last_uploaded_index(next_idx)
    except Exception as e:
        print(f"Failed to upload row {next_idx + 1} ({now_key}): {e}")

    # Return dataframe sliced up to the uploaded row for prediction
    return df.iloc[:next_idx+1]

def run_prediction_and_upload(df_uploaded):
    # Prepare features and scale
    features = ['water_pH', 'TDS', 'water_temp', 'kangkong_size', 'tilapia_size']
    X_raw = df_uploaded[features].astype(float).values
    X_scaled_all = scaler_X.transform(X_raw)
    n_features = X_scaled_all.shape[1]

    # Use last SEQ_LEN rows for input; pad if not enough rows
    if len(X_scaled_all) >= SEQ_LEN:
        input_seq = X_scaled_all[-SEQ_LEN:]
    else:
        input_seq = np.pad(X_scaled_all, ((SEQ_LEN - len(X_scaled_all), 0), (0, 0)), 'edge')

    input_seq = input_seq.reshape((1, SEQ_LEN, n_features))

    # Predict
    pred_w_scaled, pred_k_scaled, pred_t_scaled = model.predict(input_seq)

    # Inverse transform predictions
    pred_w = scaler_y_water.inverse_transform(pred_w_scaled)
    pred_k = scaler_kang.inverse_transform(pred_k_scaled)
    pred_t = scaler_til.inverse_transform(pred_t_scaled)

    pred_payload = {
        "predicted_water_pH": float(pred_w[0,0]),
        "predicted_TDS": float(pred_w[0,1]),
        "predicted_temp": float(pred_w[0,2]),
        "predicted_days_until_kangkong": float(pred_k[0,0]),
        "predicted_days_until_tilapia": float(pred_t[0,0]),
        "predicted_at": datetime.now().isoformat()
    }

    now_key = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    try:
        root_ref.child("merged_predictions").child(now_key).set(pred_payload)
        print(f"✅ Uploaded prediction at merged_predictions/{now_key}")
    except Exception as e:
        print(f"Failed to upload prediction: {e}")

def main_loop():
    while True:
        print(f"Starting upload and prediction cycle at {datetime.now().isoformat()}")
        df_uploaded = upload_next_row()  # upload one row, get data for prediction
        run_prediction_and_upload(df_uploaded)  # predict and upload
        print("Sleeping for 15 minutes...\n")
        time.sleep(900)

if __name__ == "__main__":
    main_loop()
