# model.py
import os
import numpy as np
import tensorflow as tf
from tensorflow.keras.models import Model
from tensorflow.keras.layers import Input, LSTM, Dense
from tensorflow.keras.optimizers import Adam
from sklearn.model_selection import train_test_split
from preprocessing import preprocess, SCALER_DIR, MODEL_DIR
from constants import SEQ_LEN

# ────────────────────────────────
# Load preprocessed data
# ────────────────────────────────
X, y, scaler, df = preprocess()

# Train-test split
X_train, X_val, y_train, y_val = train_test_split(
    X, y, test_size=0.2, random_state=42
)

# ────────────────────────────────
# Define LSTM Model
# ────────────────────────────────
n_features = X_train.shape[2]  # should be 4
inp = Input(shape=(SEQ_LEN, n_features), name="input_seq")

x = LSTM(128, activation="tanh")(inp)
x = Dense(64, activation="relu")(x)

# Output layer: predict all 4 parameters
out = Dense(n_features, name="output")(x)

model = Model(inputs=inp, outputs=out)
model.compile(optimizer=Adam(1e-3), loss="mse")

model.summary()

# ────────────────────────────────
# Train Model
# ────────────────────────────────
history = model.fit(
    X_train,
    y_train,
    validation_data=(X_val, y_val),
    epochs=30,
    batch_size=32,
    verbose=1
)

# ────────────────────────────────
# Save Model
# ────────────────────────────────
os.makedirs(MODEL_DIR, exist_ok=True)
model_path = os.path.join(MODEL_DIR, "lstm_water_model.h5")
model.save(model_path)

print(f"✅ Model trained and saved at {model_path}")
print(f"✅ Scaler already saved at {os.path.join(SCALER_DIR, 'scaler_X.pkl')}")
