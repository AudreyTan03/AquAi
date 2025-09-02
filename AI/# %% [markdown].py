# %% [markdown]
# LSTM Model for Water Quality Prediction
# 
# Parameters:
# - Water pH Level
# - Total Dissolved Solids (TDS)
# - Water Temperature

# %%
import numpy as np
import pandas as pd
import tensorflow as tf
from sklearn.preprocessing import MinMaxScaler
from sklearn.model_selection import train_test_split
from tensorflow.keras.models import Model
from tensorflow.keras.layers import Input, LSTM, Dense
from tensorflow.keras.optimizers import Adam
import firebase_admin
from firebase_admin import credentials, db
import os
from datetime import datetime
from dotenv import load_dotenv

# %%
load_dotenv()  
FIREBASE_KEY = os.getenv("FIREBASE_KEY")
DATABASE_URL = os.getenv("DATABASE_URL")

if not FIREBASE_KEY or not DATABASE_URL:
    raise ValueError("FIREBASE_KEY or DATABASE_URL not set in .env file!")

# %%
CSV_FILE = "pond_iot_2023.csv"

# %%
SEQ_LEN = 30 

# %%
HARVEST_KANGKONG_SIZE = 2.0
HARVEST_TILAPIA_SIZE = 2.0

# %%
cred = credentials.Certificate(FIREBASE_KEY)
if not firebase_admin._apps:
    firebase_admin.initialize_app(cred, {
        'databaseURL': DATABASE_URL
    })
else:
    print("Firebase app already initialized.")
root_ref = db.reference()


# %%
df = pd.read_csv(CSV_FILE, parse_dates=['created_date'])
df.sort_values('created_date', inplace=True)
df = df.reset_index(drop=True)

required_cols = ['id', 'created_date', 'water_pH', 'TDS', 'water_temp', 'kangkong_size', 'tilapia_size']
for c in required_cols:
    if c not in df.columns:
        raise ValueError(f"CSV is missing required column: {c}")

for col in ['water_change_flag', 'kangkong_harvest_flag', 'tilapia_harvest_flag']:
    if col not in df.columns:
        df[col] = 0

# %%
def format_datetime_key(dt):
    return dt.strftime("%Y-%m-%d_%H-%M-%S")

def compute_days_until_threshold(series_size, dates, threshold):
    n = len(series_size)
    days_until = np.full(n, np.nan, dtype=float)
    indices = np.where(series_size >= threshold)[0]
    for i in range(n):
        idxs = indices[indices >= i]
        if idxs.size == 0:
            days_until[i] = np.nan
        else:
            j = idxs[0]
            days_until[i] = (dates.iloc[j] - dates.iloc[i]).days
    return days_until

# %%
df['days_until_kangkong'] = compute_days_until_threshold(df['kangkong_size'].astype(float), df['created_date'], HARVEST_KANGKONG_SIZE)
df['days_until_tilapia'] = compute_days_until_threshold(df['tilapia_size'].astype(float), df['created_date'], HARVEST_TILAPIA_SIZE)

# %%
features = ['water_pH', 'TDS', 'water_temp', 'kangkong_size', 'tilapia_size']
X_raw = df[features].astype(float).values  

reset_water = df['water_change_flag'].astype(int).values
reset_kangkong = df['kangkong_harvest_flag'].astype(int).values
reset_tilapia = df['tilapia_harvest_flag'].astype(int).values

# %%
scaler_X = MinMaxScaler()
X_scaled_all = scaler_X.fit_transform(X_raw)

y_water_all = df[['water_pH','TDS','water_temp']].astype(float).values  
y_kang_all = df['days_until_kangkong'].values.astype(float)            
y_til_all  = df['days_until_tilapia'].values.astype(float)    



# %%
def create_sequences_multi_reset(X_scaled, y_water_raw, y_kang_raw, y_til_raw,
                                 reset_flags_water, reset_flags_kang, reset_flags_til,
                                 seq_len):

    Xs, yw, yk, yt = [], [], [], []
    sw_w, sw_k, sw_t = [], [], []

    n = X_scaled.shape[0]
    for i in range(0, n - seq_len):
        input_seq = X_scaled[i:i + seq_len]             
        target_idx = i + seq_len

        target_water = y_water_raw[target_idx]         
        target_k = y_kang_raw[target_idx]                
        target_t = y_til_raw[target_idx]                 

        win_w = reset_flags_water[i:i + seq_len]
        win_k = reset_flags_kang[i:i + seq_len]
        win_t = reset_flags_til[i:i + seq_len]

        valid_w = 1 if win_w.sum() == 0 else 0
        valid_k = 1 if (win_k.sum() == 0 and not np.isnan(target_k)) else 0
        valid_t = 1 if (win_t.sum() == 0 and not np.isnan(target_t)) else 0

        Xs.append(input_seq)
        yw.append(target_water.astype(float))
        yk.append([float(target_k) if not np.isnan(target_k) else 0.0])
        yt.append([float(target_t) if not np.isnan(target_t) else 0.0])

        sw_w.append(valid_w)
        sw_k.append(valid_k)
        sw_t.append(valid_t)

    return (np.array(Xs, dtype=float),
            np.array(yw, dtype=float),
            np.array(yk, dtype=float),
            np.array(yt, dtype=float),
            np.array(sw_w, dtype=float),
            np.array(sw_k, dtype=float),
            np.array(sw_t, dtype=float))

X_seq, y_w, y_k, y_t, sw_w, sw_k, sw_t = create_sequences_multi_reset(
    X_scaled_all, y_water_all, y_kang_all, y_til_all,
    reset_flags_water = reset_water,
    reset_flags_kang = reset_kangkong,
    reset_flags_til = reset_tilapia,
    seq_len = SEQ_LEN
)

print(f"Built {X_seq.shape[0]} sequences (seq_len={SEQ_LEN}).")
print(f"Valid water samples: {int(sw_w.sum())}, kangkong valid: {int(sw_k.sum())}, tilapia valid: {int(sw_t.sum())}")




# %%
from sklearn.preprocessing import MinMaxScaler
scaler_kang = MinMaxScaler()
scaler_til  = MinMaxScaler()
scaler_y_water = MinMaxScaler()
y_w_scaled = scaler_y_water.fit_transform(y_w)


# %%
if sw_k.sum() > 0:
    scaler_kang.fit(y_k[sw_k == 1].reshape(-1,1))
    y_k_scaled = scaler_kang.transform(y_k)
else:
    y_k_scaled = y_k.copy()

if sw_t.sum() > 0:
    scaler_til.fit(y_t[sw_t == 1].reshape(-1,1))
    y_t_scaled = scaler_til.transform(y_t)
else:
    y_t_scaled = y_t.copy()

(X_train, X_val,
 yw_train, yw_val,
 yk_train, yk_val,
 yt_train, yt_val,
 sww_train, sww_val,
 swk_train, swk_val,
 swt_train, swt_val) = train_test_split(
    X_seq, y_w_scaled, y_k_scaled, y_t_scaled,
    sw_w, sw_k, sw_t,
    test_size=0.20, random_state=42
)



# %%
n_features = X_train.shape[2]
inp = Input(shape=(SEQ_LEN, n_features), name='input_seq')
x = LSTM(128, activation='tanh')(inp)
x = Dense(64, activation='relu')(x)

w = Dense(32, activation='relu')(x)
w_out = Dense(3, name='water_out')(w)

k = Dense(16, activation='relu')(x)
k_out = Dense(1, name='kang_out')(k)

t = Dense(16, activation='relu')(x)
t_out = Dense(1, name='til_out')(t)

# %%
model = Model(inputs=inp, outputs=[w_out, k_out, t_out])
model.compile(optimizer=Adam(1e-3),
              loss={'water_out': 'mse', 'kang_out': 'mse', 'til_out': 'mse'})

model.summary()

# %%
history = model.fit(
    X_train,
    [yw_train, yk_train, yt_train],
    validation_data=(X_val, [yw_val, yk_val, yt_val]),
    epochs=30,
    batch_size=32,
    sample_weight=[sww_train, swk_train, swt_train]
)




# %%
import joblib

model.save("lstm_water_quality_model.h5")
print("✅ LSTM model saved as lstm_water_quality_model.h5")

joblib.dump(scaler_X, "scaler_X.pkl")
joblib.dump(scaler_y_water, "scaler_y_water.pkl")
joblib.dump(scaler_kang, "scaler_kang.pkl")
joblib.dump(scaler_til, "scaler_til.pkl")
print("✅ All scalers saved.")


# %%
last_water_idx = df[df['water_change_flag']==1].index.max()
last_kang_idx  = df[df['kangkong_harvest_flag']==1].index.max()
last_til_idx   = df[df['tilapia_harvest_flag']==1].index.max()

# %%
def to_int_or_minus1(x):
    return int(x) if pd.notna(x) else -1

start_idx = max(to_int_or_minus1(last_water_idx), to_int_or_minus1(last_kang_idx), to_int_or_minus1(last_til_idx)) + 1

if start_idx + SEQ_LEN <= len(X_scaled_all):
    last_window = X_scaled_all[start_idx:start_idx + SEQ_LEN]
else:
    last_window = X_scaled_all[-SEQ_LEN:]

# %%
last_window = last_window.reshape((1, SEQ_LEN, n_features))
pred_w_scaled, pred_k_scaled, pred_t_scaled = model.predict(last_window)

pred_w = scaler_y_water.inverse_transform(pred_w_scaled)  
pred_k = scaler_kang.inverse_transform(pred_k_scaled) if sw_k.sum() > 0 else np.array([[np.nan]])
pred_t = scaler_til.inverse_transform(pred_t_scaled) if sw_t.sum() > 0 else np.array([[np.nan]])

predicted_water_pH = float(pred_w[0,0])
predicted_TDS = float(pred_w[0,1])
predicted_temp = float(pred_w[0,2])
predicted_days_kangkong = float(pred_k.flatten()[0]) if not np.isnan(pred_k).all() else None
def safe_float(value, default=0.0):
    if value is None:
        return default
    if isinstance(value, float):
        if np.isnan(value) or np.isinf(value):
            return default
    return value

predicted_days_tilapia_raw = pred_t.flatten()[0] if pred_t.size > 0 else np.nan
predicted_days_tilapia = safe_float(predicted_days_tilapia_raw, default=0.0)

print("\n=== PREDICTIONS ===")
print(f"Next water -> pH: {predicted_water_pH:.3f}, TDS: {predicted_TDS:.2f}, Temp: {predicted_temp:.2f}")
print(f"Days until kangkong harvest (size {HARVEST_KANGKONG_SIZE}): {predicted_days_kangkong}")
print(f"Days until tilapia harvest (size {HARVEST_TILAPIA_SIZE}): {predicted_days_tilapia}")

# %%
now_key = format_datetime_key(datetime.now())
pred_payload = {
    "predicted_water_pH": predicted_water_pH,
    "predicted_TDS": predicted_TDS,
    "predicted_temp": predicted_temp,
    "predicted_days_until_kangkong": predicted_days_kangkong,
    "predicted_days_until_tilapia": predicted_days_tilapia,
    "predicted_at": datetime.now().isoformat()
}



# %%
root_ref.child("merged_predictions").child(now_key).set(pred_payload)
print(f"✅ Uploaded merged prediction at merged_predictions/{now_key}")


