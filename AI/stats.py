from preprocessing2 import load_data

df = load_data()
print("--- DATA STATISTICS ---")
print(df.describe())