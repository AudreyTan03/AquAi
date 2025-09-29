from supabase import create_client
import os
from constants import SUPABASE_TABLE
from dotenv import load_dotenv
from datetime import datetime

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
supabase = create_client(SUPABASE_URL, SUPABASE_KEY)

def insert_dummy_log():
    new_log = {
    "temperature_probe": 27.5,
    "ph": 7.2,
    "ammonia": 0.02,
    "water_level": 15.6,
    "timestamp": "2025-09-29T12:00:00Z"
    
    }

    response = supabase.table(SUPABASE_TABLE).insert(new_log).execute()
    print("Inserted:", response)

if __name__ == "__main__":
    insert_dummy_log()
