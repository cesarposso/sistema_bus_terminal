--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: buses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.buses (
    id_bus integer NOT NULL,
    placa character varying(10) NOT NULL,
    numero_interno character varying(20) NOT NULL,
    marca character varying(50) NOT NULL,
    modelo integer NOT NULL,
    capacidad integer NOT NULL,
    estado character varying(20) NOT NULL,
    CONSTRAINT ck_buses_capacidad_positivo CHECK ((capacidad > 0)),
    CONSTRAINT ck_buses_estado_valido CHECK (((estado)::text = ANY ((ARRAY['ACTIVO'::character varying, 'EN_MANTENIMIENTO'::character varying, 'INACTIVO'::character varying])::text[])))
);


--
-- Name: buses_id_bus_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.buses_id_bus_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: buses_id_bus_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.buses_id_bus_seq OWNED BY public.buses.id_bus;


--
-- Name: ciudades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ciudades (
    id_ciudad integer NOT NULL,
    nombre character varying(80) NOT NULL,
    departamento character varying(80) NOT NULL
);


--
-- Name: ciudades_id_ciudad_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ciudades_id_ciudad_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ciudades_id_ciudad_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ciudades_id_ciudad_seq OWNED BY public.ciudades.id_ciudad;


--
-- Name: conductores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conductores (
    id_conductor integer NOT NULL,
    tipo_documento character varying(20) NOT NULL,
    numero_documento character varying(20) NOT NULL,
    nombres character varying(80) NOT NULL,
    apellidos character varying(80) NOT NULL,
    telefono character varying(20) NOT NULL,
    numero_licencia character varying(30) NOT NULL,
    categoria_licencia character varying(20) NOT NULL,
    fecha_vencimiento_licencia date NOT NULL,
    estado character varying(20) NOT NULL,
    CONSTRAINT ck_conductores_categoria_licencia_valido CHECK (((categoria_licencia)::text = ANY ((ARRAY['C1'::character varying, 'C2'::character varying, 'C3'::character varying])::text[]))),
    CONSTRAINT ck_conductores_estado_valido CHECK (((estado)::text = ANY ((ARRAY['ACTIVO'::character varying, 'SUSPENDIDO'::character varying, 'RETIRADO'::character varying])::text[]))),
    CONSTRAINT ck_conductores_tipo_documento_valido CHECK (((tipo_documento)::text = ANY ((ARRAY['CC'::character varying, 'CE'::character varying, 'TI'::character varying, 'PASAPORTE'::character varying, 'PPT'::character varying])::text[])))
);


--
-- Name: conductores_id_conductor_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.conductores_id_conductor_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: conductores_id_conductor_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.conductores_id_conductor_seq OWNED BY public.conductores.id_conductor;


--
-- Name: pagos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pagos (
    id_pago integer NOT NULL,
    id_compra integer NOT NULL,
    metodo character varying(20) NOT NULL,
    valor numeric(12,2) NOT NULL,
    fecha_hora timestamp with time zone NOT NULL,
    estado character varying(20) NOT NULL,
    referencia_pasarela character varying(64),
    codigo_autorizacion character varying(32),
    motivo_rechazo character varying(255),
    id_usuario integer,
    CONSTRAINT ck_pagos_estado_valido CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'APROBADO'::character varying, 'RECHAZADO'::character varying])::text[]))),
    CONSTRAINT ck_pagos_metodo_valido CHECK (((metodo)::text = ANY ((ARRAY['TARJETA_CREDITO'::character varying, 'TARJETA_DEBITO'::character varying, 'PSE'::character varying, 'BILLETERA_DIGITAL'::character varying])::text[]))),
    CONSTRAINT ck_pagos_valor_positivo CHECK ((valor > (0)::numeric))
);


--
-- Name: pagos_id_pago_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pagos_id_pago_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pagos_id_pago_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pagos_id_pago_seq OWNED BY public.pagos.id_pago;


--
-- Name: reembolsos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reembolsos (
    id_reembolso integer NOT NULL,
    id_pago integer NOT NULL,
    id_cancelacion integer NOT NULL,
    valor numeric(12,2) NOT NULL,
    fecha_solicitud timestamp with time zone NOT NULL,
    fecha_procesado timestamp with time zone,
    estado character varying(20) NOT NULL,
    referencia_pasarela character varying(64),
    motivo_fallo character varying(255),
    CONSTRAINT ck_reembolsos_estado_valido CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'PROCESADO'::character varying, 'FALLIDO'::character varying])::text[]))),
    CONSTRAINT ck_reembolsos_valor_positivo CHECK ((valor > (0)::numeric))
);


--
-- Name: reembolsos_id_reembolso_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.reembolsos_id_reembolso_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: reembolsos_id_reembolso_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.reembolsos_id_reembolso_seq OWNED BY public.reembolsos.id_reembolso;


--
-- Name: rutas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rutas (
    id_ruta integer NOT NULL,
    id_ciudad_origen integer NOT NULL,
    id_ciudad_destino integer NOT NULL,
    distancia_km numeric(8,2) NOT NULL,
    duracion_estimada_min integer NOT NULL,
    precio_base numeric(12,2) NOT NULL,
    activa boolean NOT NULL,
    CONSTRAINT ck_ruta_origen_distinto_destino CHECK ((id_ciudad_origen <> id_ciudad_destino)),
    CONSTRAINT ck_rutas_distancia_km_positivo CHECK ((distancia_km > (0)::numeric)),
    CONSTRAINT ck_rutas_duracion_estimada_min_positivo CHECK ((duracion_estimada_min > 0)),
    CONSTRAINT ck_rutas_precio_base_positivo CHECK ((precio_base > (0)::numeric))
);


--
-- Name: rutas_id_ruta_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.rutas_id_ruta_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: rutas_id_ruta_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.rutas_id_ruta_seq OWNED BY public.rutas.id_ruta;


--
-- Name: sillas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sillas (
    id_silla integer NOT NULL,
    id_bus integer NOT NULL,
    numero integer NOT NULL,
    ubicacion character varying(20) NOT NULL,
    CONSTRAINT ck_sillas_numero_positivo CHECK ((numero > 0)),
    CONSTRAINT ck_sillas_ubicacion_valido CHECK (((ubicacion)::text = ANY ((ARRAY['VENTANA'::character varying, 'PASILLO'::character varying])::text[])))
);


--
-- Name: sillas_id_silla_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sillas_id_silla_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sillas_id_silla_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sillas_id_silla_seq OWNED BY public.sillas.id_silla;


--
-- Name: tokens_recuperacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tokens_recuperacion (
    id_token integer NOT NULL,
    id_usuario integer NOT NULL,
    token_hash character varying(128) NOT NULL,
    fecha_expiracion timestamp with time zone NOT NULL,
    usado boolean NOT NULL
);


--
-- Name: tokens_recuperacion_id_token_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.tokens_recuperacion_id_token_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: tokens_recuperacion_id_token_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.tokens_recuperacion_id_token_seq OWNED BY public.tokens_recuperacion.id_token;


--
-- Name: usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuarios (
    id_usuario integer NOT NULL,
    tipo_documento character varying(20) NOT NULL,
    numero_documento character varying(30) NOT NULL,
    nombres character varying(80) NOT NULL,
    apellidos character varying(80) NOT NULL,
    correo character varying(254) NOT NULL,
    telefono character varying(20) NOT NULL,
    rol character varying(20) NOT NULL,
    estado character varying(20) NOT NULL,
    fecha_registro timestamp with time zone NOT NULL,
    contrasena_hash character varying(255) NOT NULL,
    token_version integer DEFAULT 0 NOT NULL,
    CONSTRAINT ck_usuarios_estado_valido CHECK (((estado)::text = ANY ((ARRAY['ACTIVO'::character varying, 'INACTIVO'::character varying, 'BLOQUEADO'::character varying])::text[]))),
    CONSTRAINT ck_usuarios_rol_valido CHECK (((rol)::text = ANY ((ARRAY['CLIENTE'::character varying, 'ADMINISTRADOR'::character varying])::text[]))),
    CONSTRAINT ck_usuarios_tipo_documento_valido CHECK (((tipo_documento)::text = ANY ((ARRAY['CC'::character varying, 'CE'::character varying, 'TI'::character varying, 'PASAPORTE'::character varying, 'PPT'::character varying])::text[])))
);


--
-- Name: usuarios_id_usuario_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.usuarios_id_usuario_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: usuarios_id_usuario_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.usuarios_id_usuario_seq OWNED BY public.usuarios.id_usuario;


--
-- Name: viajes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.viajes (
    id_viaje integer NOT NULL,
    id_ruta integer NOT NULL,
    id_bus integer,
    id_conductor integer,
    id_admin_creador integer NOT NULL,
    fecha_hora_salida timestamp with time zone NOT NULL,
    fecha_hora_llegada_estimada timestamp with time zone NOT NULL,
    precio numeric(12,2) NOT NULL,
    estado character varying(20) NOT NULL,
    CONSTRAINT ck_viajes_estado_valido CHECK (((estado)::text = ANY ((ARRAY['PROGRAMADO'::character varying, 'EN_CURSO'::character varying, 'FINALIZADO'::character varying, 'CANCELADO'::character varying])::text[]))),
    CONSTRAINT ck_viajes_precio_positivo CHECK ((precio > (0)::numeric))
);


--
-- Name: viajes_id_viaje_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.viajes_id_viaje_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: viajes_id_viaje_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.viajes_id_viaje_seq OWNED BY public.viajes.id_viaje;


--
-- Name: buses id_bus; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.buses ALTER COLUMN id_bus SET DEFAULT nextval('public.buses_id_bus_seq'::regclass);


--
-- Name: ciudades id_ciudad; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ciudades ALTER COLUMN id_ciudad SET DEFAULT nextval('public.ciudades_id_ciudad_seq'::regclass);


--
-- Name: conductores id_conductor; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conductores ALTER COLUMN id_conductor SET DEFAULT nextval('public.conductores_id_conductor_seq'::regclass);


--
-- Name: pagos id_pago; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos ALTER COLUMN id_pago SET DEFAULT nextval('public.pagos_id_pago_seq'::regclass);


--
-- Name: reembolsos id_reembolso; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reembolsos ALTER COLUMN id_reembolso SET DEFAULT nextval('public.reembolsos_id_reembolso_seq'::regclass);


--
-- Name: rutas id_ruta; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas ALTER COLUMN id_ruta SET DEFAULT nextval('public.rutas_id_ruta_seq'::regclass);


--
-- Name: sillas id_silla; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sillas ALTER COLUMN id_silla SET DEFAULT nextval('public.sillas_id_silla_seq'::regclass);


--
-- Name: tokens_recuperacion id_token; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens_recuperacion ALTER COLUMN id_token SET DEFAULT nextval('public.tokens_recuperacion_id_token_seq'::regclass);


--
-- Name: usuarios id_usuario; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios ALTER COLUMN id_usuario SET DEFAULT nextval('public.usuarios_id_usuario_seq'::regclass);


--
-- Name: viajes id_viaje; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.viajes ALTER COLUMN id_viaje SET DEFAULT nextval('public.viajes_id_viaje_seq'::regclass);


--
-- Name: buses buses_numero_interno_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.buses
    ADD CONSTRAINT buses_numero_interno_key UNIQUE (numero_interno);


--
-- Name: buses buses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.buses
    ADD CONSTRAINT buses_pkey PRIMARY KEY (id_bus);


--
-- Name: buses buses_placa_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.buses
    ADD CONSTRAINT buses_placa_key UNIQUE (placa);


--
-- Name: ciudades ciudades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ciudades
    ADD CONSTRAINT ciudades_pkey PRIMARY KEY (id_ciudad);


--
-- Name: conductores conductores_numero_documento_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conductores
    ADD CONSTRAINT conductores_numero_documento_key UNIQUE (numero_documento);


--
-- Name: conductores conductores_numero_licencia_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conductores
    ADD CONSTRAINT conductores_numero_licencia_key UNIQUE (numero_licencia);


--
-- Name: conductores conductores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conductores
    ADD CONSTRAINT conductores_pkey PRIMARY KEY (id_conductor);


--
-- Name: pagos pagos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_pkey PRIMARY KEY (id_pago);


--
-- Name: pagos pagos_referencia_pasarela_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagos
    ADD CONSTRAINT pagos_referencia_pasarela_key UNIQUE (referencia_pasarela);


--
-- Name: reembolsos reembolsos_id_cancelacion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reembolsos
    ADD CONSTRAINT reembolsos_id_cancelacion_key UNIQUE (id_cancelacion);


--
-- Name: reembolsos reembolsos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reembolsos
    ADD CONSTRAINT reembolsos_pkey PRIMARY KEY (id_reembolso);


--
-- Name: reembolsos reembolsos_referencia_pasarela_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reembolsos
    ADD CONSTRAINT reembolsos_referencia_pasarela_key UNIQUE (referencia_pasarela);


--
-- Name: rutas rutas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas
    ADD CONSTRAINT rutas_pkey PRIMARY KEY (id_ruta);


--
-- Name: sillas sillas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sillas
    ADD CONSTRAINT sillas_pkey PRIMARY KEY (id_silla);


--
-- Name: tokens_recuperacion tokens_recuperacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens_recuperacion
    ADD CONSTRAINT tokens_recuperacion_pkey PRIMARY KEY (id_token);


--
-- Name: tokens_recuperacion tokens_recuperacion_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens_recuperacion
    ADD CONSTRAINT tokens_recuperacion_token_hash_key UNIQUE (token_hash);


--
-- Name: ciudades uq_ciudad_nombre_departamento; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ciudades
    ADD CONSTRAINT uq_ciudad_nombre_departamento UNIQUE (nombre, departamento);


--
-- Name: rutas uq_ruta_origen_destino; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas
    ADD CONSTRAINT uq_ruta_origen_destino UNIQUE (id_ciudad_origen, id_ciudad_destino);


--
-- Name: sillas uq_silla_bus_numero; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sillas
    ADD CONSTRAINT uq_silla_bus_numero UNIQUE (id_bus, numero);


--
-- Name: usuarios usuarios_correo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_correo_key UNIQUE (correo);


--
-- Name: usuarios usuarios_numero_documento_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_numero_documento_key UNIQUE (numero_documento);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id_usuario);


--
-- Name: viajes viajes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.viajes
    ADD CONSTRAINT viajes_pkey PRIMARY KEY (id_viaje);


--
-- Name: ix_pagos_id_compra; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagos_id_compra ON public.pagos USING btree (id_compra);


--
-- Name: ix_pagos_id_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagos_id_usuario ON public.pagos USING btree (id_usuario);


--
-- Name: ix_reembolsos_id_pago; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_reembolsos_id_pago ON public.reembolsos USING btree (id_pago);


--
-- Name: ix_rutas_id_ciudad_destino; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_rutas_id_ciudad_destino ON public.rutas USING btree (id_ciudad_destino);


--
-- Name: ix_rutas_id_ciudad_origen; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_rutas_id_ciudad_origen ON public.rutas USING btree (id_ciudad_origen);


--
-- Name: ix_sillas_id_bus; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sillas_id_bus ON public.sillas USING btree (id_bus);


--
-- Name: ix_tokens_recuperacion_id_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_tokens_recuperacion_id_usuario ON public.tokens_recuperacion USING btree (id_usuario);


--
-- Name: ix_viajes_fecha_hora_salida; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_viajes_fecha_hora_salida ON public.viajes USING btree (fecha_hora_salida);


--
-- Name: ix_viajes_id_bus; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_viajes_id_bus ON public.viajes USING btree (id_bus);


--
-- Name: ix_viajes_id_conductor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_viajes_id_conductor ON public.viajes USING btree (id_conductor);


--
-- Name: ix_viajes_id_ruta; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_viajes_id_ruta ON public.viajes USING btree (id_ruta);


--
-- Name: uq_pagos_compra_activa; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_pagos_compra_activa ON public.pagos USING btree (id_compra) WHERE ((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'APROBADO'::character varying])::text[]));


--
-- Name: uq_usuarios_correo_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_usuarios_correo_lower ON public.usuarios USING btree (lower((correo)::text));


--
-- Name: reembolsos reembolsos_id_pago_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reembolsos
    ADD CONSTRAINT reembolsos_id_pago_fkey FOREIGN KEY (id_pago) REFERENCES public.pagos(id_pago);


--
-- Name: rutas rutas_id_ciudad_destino_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas
    ADD CONSTRAINT rutas_id_ciudad_destino_fkey FOREIGN KEY (id_ciudad_destino) REFERENCES public.ciudades(id_ciudad);


--
-- Name: rutas rutas_id_ciudad_origen_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rutas
    ADD CONSTRAINT rutas_id_ciudad_origen_fkey FOREIGN KEY (id_ciudad_origen) REFERENCES public.ciudades(id_ciudad);


--
-- Name: sillas sillas_id_bus_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sillas
    ADD CONSTRAINT sillas_id_bus_fkey FOREIGN KEY (id_bus) REFERENCES public.buses(id_bus);


--
-- Name: tokens_recuperacion tokens_recuperacion_id_usuario_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tokens_recuperacion
    ADD CONSTRAINT tokens_recuperacion_id_usuario_fkey FOREIGN KEY (id_usuario) REFERENCES public.usuarios(id_usuario);


--
-- Name: viajes viajes_id_bus_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.viajes
    ADD CONSTRAINT viajes_id_bus_fkey FOREIGN KEY (id_bus) REFERENCES public.buses(id_bus);


--
-- Name: viajes viajes_id_conductor_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.viajes
    ADD CONSTRAINT viajes_id_conductor_fkey FOREIGN KEY (id_conductor) REFERENCES public.conductores(id_conductor);


--
-- Name: viajes viajes_id_ruta_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.viajes
    ADD CONSTRAINT viajes_id_ruta_fkey FOREIGN KEY (id_ruta) REFERENCES public.rutas(id_ruta);


--
-- PostgreSQL database dump complete
--


