import os
import numpy as np
import tensorflow as tf
from tensorflow.keras.models import Model
from tensorflow.keras.layers import Input, LSTM, Dense
from tensorflow.keras.optimizers import Adam
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
import joblib

# Import your preprocessing function
from preprocessing2 import preprocess, SCALER_DIR, MODEL_DIR
from constants import SEQ_LEN

def train_and_evaluate():
    # 1. Load Data
    # Note: We don't need 'df' for training, just X, y, and scaler
    X, y, scaler, _ = preprocess()

    # 2. Split Data
    X_train, X_val, y_train, y_val = train_test_split(
        X, y, test_size=0.2, random_state=42, shuffle=False 
        # shuffle=False is often better for time-series to simulate "future" data
    )

    n_features = X_train.shape[2]  
    
    # 3. Define Model
    inp = Input(shape=(SEQ_LEN, n_features), name="input_seq")
    x = LSTM(128, activation="tanh", return_sequences=False)(inp)
    x = Dense(64, activation="relu")(x)
    out = Dense(n_features, name="output")(x)

    model = Model(inputs=inp, outputs=out)
    model.compile(optimizer=Adam(1e-3), loss="mse")

    model.summary()

    # 4. Train
    print("\n🚀 Starting Training...")
    history = model.fit(
        X_train,
        y_train,
        validation_data=(X_val, y_val),
        epochs=30,
        batch_size=32,
        verbose=1
    )

    # 5. Save Model
    os.makedirs(MODEL_DIR, exist_ok=True)
    model_path = os.path.join(MODEL_DIR, "lstm_water_model1.keras")
    model.save(model_path)
    print(f"✅ Model saved at {model_path}")

    # ==========================================
    # 6. EVALUATION (Metrics in Real Units)
    # ==========================================
    print("\n📊 Calculating Metrics...")

    # Predict on validation set
    y_pred_scaled = model.predict(X_val)

    # INVERSE TRANSFORM
    # We must convert the 0-1 scaled values back to real units (pH, Temp, etc.)
    y_val_real = scaler.inverse_transform(y_val)
    y_pred_real = scaler.inverse_transform(y_pred_scaled)

    # Calculate Global Metrics
    mse = mean_squared_error(y_val_real, y_pred_real)
    rmse = np.sqrt(mse)
    mae = mean_absolute_error(y_val_real, y_pred_real)
    r2 = r2_score(y_val_real, y_pred_real)

    print(f"\n--- 🌎 Overall Model Performance ---")
    print(f"RMSE (Root Mean Square Error): {rmse:.4f}")
    print(f"MAE  (Mean Absolute Error):    {mae:.4f}")
    print(f"R² Score (Accuracy fit):       {r2:.4f}")

    # Calculate Metrics Per Feature
    # features order based on your preprocessing: ['temperature_probe', 'ph', 'ammonia', 'water_level']
    feature_names = ['Temp', 'pH', 'Ammonia', 'Level']
    
    print(f"\n--- 🔬 Performance by Sensor ---")
    for i, name in enumerate(feature_names):
        # Slice the specific column for all rows
        real_vals = y_val_real[:, i]
        pred_vals = y_pred_real[:, i]
        
        f_mae = mean_absolute_error(real_vals, pred_vals)
        f_rmse = np.sqrt(mean_squared_error(real_vals, pred_vals))
        
        print(f"Sensor: {name:<10} | MAE: {f_mae:.4f} | RMSE: {f_rmse:.4f}")

if __name__ == "__main__":
    train_and_evaluate()