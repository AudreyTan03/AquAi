import pandas as pd
import numpy as np
from sklearn.preprocessing import MinMaxScaler
import joblib

# Load your training data CSV or data source
df_train = pd.read_csv("pond_iot_2023.csv")  # Replace with your actual training CSV

# Example: Fit scaler for inputs (X)
features = ['water_pH', 'TDS', 'water_temp', 'kangkong_size', 'tilapia_size']
X_train = df_train[features].astype(float).values

scaler_X = MinMaxScaler()
scaler_X.fit(X_train)
joblib.dump(scaler_X, "scaler_X.save")

# Fit scaler for water quality targets (y_water)
y_water_train = df_train[['water_pH', 'TDS', 'water_temp']].astype(float).values
scaler_y_water = MinMaxScaler()
scaler_y_water.fit(y_water_train)
joblib.dump(scaler_y_water, "scaler_y_water.save")

# Fit scaler for kangkong days target
kangkong_days_train = df_train[['kangkong_size']].astype(float).values  # adjust if needed
scaler_kang = MinMaxScaler()
scaler_kang.fit(kangkong_days_train)
joblib.dump(scaler_kang, "scaler_kang.save")

# Fit scaler for tilapia days target
tilapia_days_train = df_train[['tilapia_size']].astype(float).values  # adjust if needed
scaler_til = MinMaxScaler()
scaler_til.fit(tilapia_days_train)
joblib.dump(scaler_til, "scaler_til.save")

print("All scalers fitted and saved successfully.")
