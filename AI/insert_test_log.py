# insert_test_log.py
import os
import random
import pandas as pd
from supabase import create_client, Client
from dotenv import load_dotenv
from constants import *

load_dotenv()
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("❌ SUPABASE_URL or SUPABASE_KEY not set in .env!")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

def insert_dummy_log():
    new_log = {
        "temperature_probe": round(random.uniform(22, 30), 2),
        "ph": round(random.uniform(6.5, 8.5), 2),
        "ammonia": round(random.uniform(0, 1), 3),
        "water_level": round(random.uniform(10, 30), 2),
        "timestamp": pd.Timestamp.utcnow().isoformat()
    }

    response = supabase.table(SUPABASE_TABLE).insert(new_log).execute()
    print("✅ Inserted test log:", response.data)

if __name__ == "__main__":
    insert_dummy_log()
