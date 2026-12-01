-- Włączenie rozszerzenia do generowania UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tabela Użytkowników
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(100),
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Tabela Podróży / Planów
CREATE TABLE trips (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    destination VARCHAR(255) NOT NULL,
    start_date DATE,
    end_date DATE,
    budget_estimate DECIMAL(10, 2),
    currency VARCHAR(10) DEFAULT 'PLN',
    status VARCHAR(50) DEFAULT 'PLANNED', -- np. PLANNED, COMPLETED
    s3_key VARCHAR(500),  -- oryginalny plik GPX / plan JSON w chmurze
    s3_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Punkty Trasy / Odwiedzone Miejsca / Rekonstrukcja
CREATE TABLE trip_points (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    visited_at TIMESTAMP WITH TIME ZONE,
    order_index INT DEFAULT 0,
    description TEXT,
    is_confirmed BOOLEAN DEFAULT FALSE,
    photo_s3_key TEXT,  -- zdjęcie punktu (klucz obiektu w S3)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Multimedia (Zdjęcia powiązane z punktami trasy)
CREATE TABLE media (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    trip_point_id UUID NOT NULL REFERENCES trip_points(id) ON DELETE CASCADE,
    storage_url TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indeksy pod szybkie wyszukiwanie przestrzenne i relacyjne
CREATE INDEX idx_trips_user_id ON trips(user_id);
CREATE INDEX idx_trip_points_trip_id ON trip_points(trip_id);
CREATE INDEX idx_trip_points_coords ON trip_points(latitude, longitude);