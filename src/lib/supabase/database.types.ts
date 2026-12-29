export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ajustes_plataforma: {
        Row: {
          id: boolean
          stripe_fijo: number
          stripe_pct: number
          updated_at: string
        }
        Insert: {
          id?: boolean
          stripe_fijo?: number
          stripe_pct?: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          stripe_fijo?: number
          stripe_pct?: number
          updated_at?: string
        }
        Relationships: []
      }
      anios: {
        Row: {
          anio: number
          created_at: string
          id: number
        }
        Insert: {
          anio: number
          created_at?: string
          id?: number
        }
        Update: {
          anio?: number
          created_at?: string
          id?: number
        }
        Relationships: []
      }
      aperturas_remotas: {
        Row: {
          boton_id: number | null
          created_at: string
          detalle: string | null
          domicilio_id: number | null
          fraccionamiento_id: number
          id: number
          motivo: string | null
          nota: string | null
          origen: string
          resultado: string
          salida_id: string | null
          salida_nombre: string | null
          user_id: string
        }
        Insert: {
          boton_id?: number | null
          created_at?: string
          detalle?: string | null
          domicilio_id?: number | null
          fraccionamiento_id: number
          id?: number
          motivo?: string | null
          nota?: string | null
          origen?: string
          resultado: string
          salida_id?: string | null
          salida_nombre?: string | null
          user_id: string
        }
        Update: {
          boton_id?: number | null
          created_at?: string
          detalle?: string | null
          domicilio_id?: number | null
          fraccionamiento_id?: number
          id?: number
          motivo?: string | null
          nota?: string | null
          origen?: string
          resultado?: string
          salida_id?: string | null
          salida_nombre?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "aperturas_remotas_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      app_botones: {
        Row: {
          ancho_completo: boolean
          created_at: string
          estilo: string
          fraccionamiento_id: number
          icono: string
          id: number
          nombre: string
          orden: number
          salida_id: string | null
          salida_nombre: string | null
        }
        Insert: {
          ancho_completo?: boolean
          created_at?: string
          estilo?: string
          fraccionamiento_id: number
          icono?: string
          id?: number
          nombre: string
          orden: number
          salida_id?: string | null
          salida_nombre?: string | null
        }
        Update: {
          ancho_completo?: boolean
          created_at?: string
          estilo?: string
          fraccionamiento_id?: number
          icono?: string
          id?: number
          nombre?: string
          orden?: number
          salida_id?: string | null
          salida_nombre?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "app_botones_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      concepto_pago_acceso: {
        Row: {
          concepto_pago_id: number
          created_at: string
          fraccionamiento_id: number
          id: number
          medios: Database["public"]["Enums"]["medio_acceso"][]
          perfil_corriente_id: string | null
          perfil_corriente_nombre: string | null
          perfil_moroso_id: string | null
          perfil_moroso_nombre: string | null
        }
        Insert: {
          concepto_pago_id: number
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          medios?: Database["public"]["Enums"]["medio_acceso"][]
          perfil_corriente_id?: string | null
          perfil_corriente_nombre?: string | null
          perfil_moroso_id?: string | null
          perfil_moroso_nombre?: string | null
        }
        Update: {
          concepto_pago_id?: number
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          medios?: Database["public"]["Enums"]["medio_acceso"][]
          perfil_corriente_id?: string | null
          perfil_corriente_nombre?: string | null
          perfil_moroso_id?: string | null
          perfil_moroso_nombre?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "concepto_pago_acceso_concepto_pago_id_fkey"
            columns: ["concepto_pago_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "conceptos_pago"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "concepto_pago_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      conceptos_descuento: {
        Row: {
          created_at: string
          fraccionamiento_id: number
          id: number
          monto_descuento: number
          nombre: string
        }
        Insert: {
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          monto_descuento: number
          nombre: string
        }
        Update: {
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          monto_descuento?: number
          nombre?: string
        }
        Relationships: [
          {
            foreignKeyName: "conceptos_descuento_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      conceptos_pago: {
        Row: {
          created_at: string
          fraccionamiento_id: number
          id: number
          importe: number
          nombre: string
          tipo_pago_id: number
        }
        Insert: {
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          importe: number
          nombre: string
          tipo_pago_id: number
        }
        Update: {
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          importe?: number
          nombre?: string
          tipo_pago_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "conceptos_pago_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conceptos_pago_tipo_pago_id_fkey"
            columns: ["tipo_pago_id"]
            isOneToOne: false
            referencedRelation: "tipo_pago"
            referencedColumns: ["id"]
          },
        ]
      }
      conceptos_recargo: {
        Row: {
          created_at: string
          fraccionamiento_id: number
          id: number
          monto_recargo: number
          nombre: string
        }
        Insert: {
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          monto_recargo: number
          nombre: string
        }
        Update: {
          created_at?: string
          fraccionamiento_id?: number
          id?: number
          monto_recargo?: number
          nombre?: string
        }
        Relationships: [
          {
            foreignKeyName: "conceptos_recargo_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      consultas_telefono_vigilancia: {
        Row: {
          created_at: string
          domicilio_id: number
          fraccionamiento_id: number
          id: number
          residente_id: number | null
          user_id: string
        }
        Insert: {
          created_at?: string
          domicilio_id: number
          fraccionamiento_id: number
          id?: never
          residente_id?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          domicilio_id?: number
          fraccionamiento_id?: number
          id?: never
          residente_id?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consultas_telefono_vigilancia_domicilio_id_fkey"
            columns: ["domicilio_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultas_telefono_vigilancia_domicilio_id_fkey"
            columns: ["domicilio_id"]
            isOneToOne: false
            referencedRelation: "domicilios_info"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultas_telefono_vigilancia_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultas_telefono_vigilancia_residente_id_fkey"
            columns: ["residente_id"]
            isOneToOne: false
            referencedRelation: "residentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consultas_telefono_vigilancia_residente_id_fkey"
            columns: ["residente_id"]
            isOneToOne: false
            referencedRelation: "residentes_info"
            referencedColumns: ["id"]
          },
        ]
      }
      controles_acceso: {
        Row: {
          botones: Json
          control_id: string | null
          created_at: string
          descripcion: string | null
          domicilio_id: number
          fraccionamiento_id: number
          id: number
        }
        Insert: {
          botones: Json
          control_id?: string | null
          created_at?: string
          descripcion?: string | null
          domicilio_id: number
          fraccionamiento_id?: number
          id?: number
        }
        Update: {
          botones?: Json
          control_id?: string | null
          created_at?: string
          descripcion?: string | null
          domicilio_id?: number
          fraccionamiento_id?: number
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "controles_acceso_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "controles_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      cuentas_residente: {
        Row: {
          activo: boolean
          created_at: string
          debe_cambiar_password: boolean
          telefono: string
          user_id: string
        }
        Insert: {
          activo?: boolean
          created_at?: string
          debe_cambiar_password?: boolean
          telefono: string
          user_id: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          debe_cambiar_password?: boolean
          telefono?: string
          user_id?: string
        }
        Relationships: []
      }
      cuotas: {
        Row: {
          anio: number
          cancelada_en: string | null
          cancelada_por: string | null
          concepto_id: number
          created_at: string
          domicilio_id: number
          estatus_id: number
          fecha_vencimiento: string
          fraccionamiento_id: number
          id: number
          importe: number
          mes: number
          motivo_cancelacion: string | null
        }
        Insert: {
          anio: number
          cancelada_en?: string | null
          cancelada_por?: string | null
          concepto_id: number
          created_at?: string
          domicilio_id: number
          estatus_id: number
          fecha_vencimiento: string
          fraccionamiento_id?: number
          id?: number
          importe: number
          mes: number
          motivo_cancelacion?: string | null
        }
        Update: {
          anio?: number
          cancelada_en?: string | null
          cancelada_por?: string | null
          concepto_id?: number
          created_at?: string
          domicilio_id?: number
          estatus_id?: number
          fecha_vencimiento?: string
          fraccionamiento_id?: number
          id?: number
          importe?: number
          mes?: number
          motivo_cancelacion?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cuotas_concepto_id_fkey"
            columns: ["concepto_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "conceptos_pago"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "cuotas_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "cuotas_estatus_id_fkey"
            columns: ["estatus_id"]
            isOneToOne: false
            referencedRelation: "estatus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cuotas_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      cuotas_cancelaciones: {
        Row: {
          accion: string
          created_at: string
          cuota_id: number
          fraccionamiento_id: number
          id: number
          motivo: string | null
          usuario_id: string | null
        }
        Insert: {
          accion: string
          created_at?: string
          cuota_id: number
          fraccionamiento_id: number
          id?: number
          motivo?: string | null
          usuario_id?: string | null
        }
        Update: {
          accion?: string
          created_at?: string
          cuota_id?: number
          fraccionamiento_id?: number
          id?: number
          motivo?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cuotas_cancelaciones_cuota_id_fkey"
            columns: ["cuota_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "cuotas"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "cuotas_cancelaciones_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      cuotas_plataforma: {
        Row: {
          anio: number
          cancelada_en: string | null
          cancelada_motivo: string | null
          cancelada_por: string | null
          created_at: string
          created_by: string | null
          estatus: string
          fecha_vencimiento: string
          fraccionamiento_id: number
          id: number
          importe: number
          mes: number
        }
        Insert: {
          anio: number
          cancelada_en?: string | null
          cancelada_motivo?: string | null
          cancelada_por?: string | null
          created_at?: string
          created_by?: string | null
          estatus?: string
          fecha_vencimiento: string
          fraccionamiento_id: number
          id?: number
          importe: number
          mes: number
        }
        Update: {
          anio?: number
          cancelada_en?: string | null
          cancelada_motivo?: string | null
          cancelada_por?: string | null
          created_at?: string
          created_by?: string | null
          estatus?: string
          fecha_vencimiento?: string
          fraccionamiento_id?: number
          id?: number
          importe?: number
          mes?: number
        }
        Relationships: [
          {
            foreignKeyName: "cuotas_plataforma_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      descuento_cuota: {
        Row: {
          concepto_descuento_id: number
          created_at: string
          cuota_id: number
          fraccionamiento_id: number
          id: number
        }
        Insert: {
          concepto_descuento_id: number
          created_at?: string
          cuota_id: number
          fraccionamiento_id?: number
          id?: number
        }
        Update: {
          concepto_descuento_id?: number
          created_at?: string
          cuota_id?: number
          fraccionamiento_id?: number
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "descuento_cuota_concepto_descuento_id_fkey"
            columns: ["concepto_descuento_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "conceptos_descuento"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "descuento_cuota_cuota_id_fkey"
            columns: ["cuota_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "cuotas"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "descuento_cuota_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      dispositivos_residente: {
        Row: {
          device_id: string
          ligado_en: string
          nombre: string | null
          user_id: string
        }
        Insert: {
          device_id: string
          ligado_en?: string
          nombre?: string | null
          user_id: string
        }
        Update: {
          device_id?: string
          ligado_en?: string
          nombre?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dispositivos_residente_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "cuentas_residente"
            referencedColumns: ["user_id"]
          },
        ]
      }
      domicilio_concepto: {
        Row: {
          concepto_id: number
          created_at: string
          domicilio_id: number
          fraccionamiento_id: number
          id: number
        }
        Insert: {
          concepto_id: number
          created_at?: string
          domicilio_id: number
          fraccionamiento_id?: number
          id?: number
        }
        Update: {
          concepto_id?: number
          created_at?: string
          domicilio_id?: number
          fraccionamiento_id?: number
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "domicilio_concepto_concepto_id_fkey"
            columns: ["concepto_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "conceptos_pago"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "domicilio_concepto_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "domicilio_concepto_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      domicilios: {
        Row: {
          acceso_forzado: string | null
          acceso_forzado_en: string | null
          acceso_forzado_por: string | null
          created_at: string
          created_by: string
          direccion: string
          es_servicio: boolean
          fecha_alta: string
          fraccionamiento_id: number
          id: number
          observaciones: string | null
          perfil_asignado_id: string | null
          perfil_servicio_id: string | null
          perfil_servicio_nombre: string | null
          titular_id: string | null
        }
        Insert: {
          acceso_forzado?: string | null
          acceso_forzado_en?: string | null
          acceso_forzado_por?: string | null
          created_at?: string
          created_by: string
          direccion: string
          es_servicio?: boolean
          fecha_alta: string
          fraccionamiento_id?: number
          id?: number
          observaciones?: string | null
          perfil_asignado_id?: string | null
          perfil_servicio_id?: string | null
          perfil_servicio_nombre?: string | null
          titular_id?: string | null
        }
        Update: {
          acceso_forzado?: string | null
          acceso_forzado_en?: string | null
          acceso_forzado_por?: string | null
          created_at?: string
          created_by?: string
          direccion?: string
          es_servicio?: boolean
          fecha_alta?: string
          fraccionamiento_id?: number
          id?: number
          observaciones?: string | null
          perfil_asignado_id?: string | null
          perfil_servicio_id?: string | null
          perfil_servicio_nombre?: string | null
          titular_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "domicilios_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "domicilios_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users_info"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "domicilios_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      estatus: {
        Row: {
          created_at: string
          id: number
          name: string
        }
        Insert: {
          created_at?: string
          id?: number
          name: string
        }
        Update: {
          created_at?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      fraccionamiento_botones: {
        Row: {
          boton: number
          fraccionamiento_id: number
          panel_codigo: string
          panel_id: string
          salida: number
          salida_alias: string | null
        }
        Insert: {
          boton: number
          fraccionamiento_id: number
          panel_codigo: string
          panel_id: string
          salida: number
          salida_alias?: string | null
        }
        Update: {
          boton?: number
          fraccionamiento_id?: number
          panel_codigo?: string
          panel_id?: string
          salida?: number
          salida_alias?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraccionamiento_botones_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      fraccionamiento_medios: {
        Row: {
          fraccionamiento_id: number
          medio: Database["public"]["Enums"]["medio_acceso"]
        }
        Insert: {
          fraccionamiento_id: number
          medio: Database["public"]["Enums"]["medio_acceso"]
        }
        Update: {
          fraccionamiento_id?: number
          medio?: Database["public"]["Enums"]["medio_acceso"]
        }
        Relationships: [
          {
            foreignKeyName: "fraccionamiento_medios_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      fraccionamientos: {
        Row: {
          activo: boolean
          created_at: string
          id: number
          instalacion_id: string | null
          instalacion_nombre: string | null
          max_controles: number
          max_domicilios: number
          max_residentes: number
          max_residentes_app: number
          max_tarjetas: number
          nombre: string
          perfil_vigilancia_id: string | null
          slug: string
          titular_vigilancia_id: string | null
        }
        Insert: {
          activo?: boolean
          created_at?: string
          id?: number
          instalacion_id?: string | null
          instalacion_nombre?: string | null
          max_controles?: number
          max_domicilios?: number
          max_residentes?: number
          max_residentes_app?: number
          max_tarjetas?: number
          nombre: string
          perfil_vigilancia_id?: string | null
          slug: string
          titular_vigilancia_id?: string | null
        }
        Update: {
          activo?: boolean
          created_at?: string
          id?: number
          instalacion_id?: string | null
          instalacion_nombre?: string | null
          max_controles?: number
          max_domicilios?: number
          max_residentes?: number
          max_residentes_app?: number
          max_tarjetas?: number
          nombre?: string
          perfil_vigilancia_id?: string | null
          slug?: string
          titular_vigilancia_id?: string | null
        }
        Relationships: []
      }
      fraccionamientos_mensualidad: {
        Row: {
          dia_vencimiento: number
          fraccionamiento_id: number
          mensualidad: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          dia_vencimiento?: number
          fraccionamiento_id: number
          mensualidad?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          dia_vencimiento?: number
          fraccionamiento_id?: number
          mensualidad?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fraccionamientos_mensualidad_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: true
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      intentos_password: {
        Row: {
          creado_en: string
          id: number
          user_id: string
        }
        Insert: {
          creado_en?: string
          id?: never
          user_id: string
        }
        Update: {
          creado_en?: string
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      meses: {
        Row: {
          created_at: string
          id: number
          name: string
        }
        Insert: {
          created_at?: string
          id?: number
          name: string
        }
        Update: {
          created_at?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      metodos_pago: {
        Row: {
          created_at: string
          id: number
          name: string
        }
        Insert: {
          created_at?: string
          id?: number
          name: string
        }
        Update: {
          created_at?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      movimientos_financieros: {
        Row: {
          created_at: string
          descripcion: string
          fecha_movimiento: string
          fraccionamiento_id: number
          id: number
          importe: number
          metodo_pago_id: number
          pago_en_linea_id: number | null
          referencia: string
          tipo_id: number
          user_id: string | null
        }
        Insert: {
          created_at?: string
          descripcion: string
          fecha_movimiento: string
          fraccionamiento_id?: number
          id?: number
          importe: number
          metodo_pago_id: number
          pago_en_linea_id?: number | null
          referencia?: string
          tipo_id: number
          user_id?: string | null
        }
        Update: {
          created_at?: string
          descripcion?: string
          fecha_movimiento?: string
          fraccionamiento_id?: number
          id?: number
          importe?: number
          metodo_pago_id?: number
          pago_en_linea_id?: number | null
          referencia?: string
          tipo_id?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_financieros_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_financieros_metodo_pago_id_fkey"
            columns: ["metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "metodos_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_financieros_pago_en_linea_id_fkey"
            columns: ["pago_en_linea_id"]
            isOneToOne: false
            referencedRelation: "pagos_en_linea"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_financieros_tipo_id_fkey"
            columns: ["tipo_id"]
            isOneToOne: false
            referencedRelation: "tipos_movimientos"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos: {
        Row: {
          concepto_id: number | null
          created_at: string
          cuota_id: number | null
          domicilio_id: number
          fecha_pago: string
          fraccionamiento_id: number
          id: number
          importe: number
          metodo_pago_id: number
          pago_en_linea_id: number | null
          recibo: Json | null
          referencia: string
          user_id: string | null
        }
        Insert: {
          concepto_id?: number | null
          created_at?: string
          cuota_id?: number | null
          domicilio_id: number
          fecha_pago: string
          fraccionamiento_id?: number
          id?: number
          importe: number
          metodo_pago_id: number
          pago_en_linea_id?: number | null
          recibo?: Json | null
          referencia?: string
          user_id?: string | null
        }
        Update: {
          concepto_id?: number | null
          created_at?: string
          cuota_id?: number | null
          domicilio_id?: number
          fecha_pago?: string
          fraccionamiento_id?: number
          id?: number
          importe?: number
          metodo_pago_id?: number
          pago_en_linea_id?: number | null
          recibo?: Json | null
          referencia?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_concepto_id_fkey"
            columns: ["concepto_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "conceptos_pago"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "pagos_cuota_id_fkey"
            columns: ["cuota_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "cuotas"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "pagos_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "pagos_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_metodo_pago_id_fkey"
            columns: ["metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "metodos_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_pago_en_linea_id_fkey"
            columns: ["pago_en_linea_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "pagos_en_linea"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
        ]
      }
      pagos_en_linea: {
        Row: {
          comision: number
          comision_stripe: number | null
          created_at: string
          cuenta_id: string
          cuotas: Json
          detalle: string | null
          domicilio_id: number | null
          estado: string
          fraccionamiento_id: number
          id: number
          importe: number
          pagado_at: string | null
          payment_intent_id: string | null
          sesion_id: string | null
          tarifa_fijo: number
          tarifa_pct: number
          total: number
          user_id: string | null
        }
        Insert: {
          comision?: number
          comision_stripe?: number | null
          created_at?: string
          cuenta_id: string
          cuotas: Json
          detalle?: string | null
          domicilio_id?: number | null
          estado?: string
          fraccionamiento_id: number
          id?: number
          importe: number
          pagado_at?: string | null
          payment_intent_id?: string | null
          sesion_id?: string | null
          tarifa_fijo: number
          tarifa_pct: number
          total: number
          user_id?: string | null
        }
        Update: {
          comision?: number
          comision_stripe?: number | null
          created_at?: string
          cuenta_id?: string
          cuotas?: Json
          detalle?: string | null
          domicilio_id?: number | null
          estado?: string
          fraccionamiento_id?: number
          id?: number
          importe?: number
          pagado_at?: string | null
          payment_intent_id?: string | null
          sesion_id?: string | null
          tarifa_fijo?: number
          tarifa_pct?: number
          total?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_en_linea_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "pagos_en_linea_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos_extra_plataforma: {
        Row: {
          concepto: string
          created_at: string
          fecha_pago: string
          folio: string
          fraccionamiento_id: number
          id: number
          importe: number
          metodo_pago_id: number
          referencia: string | null
          registrado_por: string | null
        }
        Insert: {
          concepto: string
          created_at?: string
          fecha_pago: string
          folio?: string
          fraccionamiento_id: number
          id?: number
          importe: number
          metodo_pago_id: number
          referencia?: string | null
          registrado_por?: string | null
        }
        Update: {
          concepto?: string
          created_at?: string
          fecha_pago?: string
          folio?: string
          fraccionamiento_id?: number
          id?: number
          importe?: number
          metodo_pago_id?: number
          referencia?: string | null
          registrado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_extra_plataforma_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_extra_plataforma_metodo_pago_id_fkey"
            columns: ["metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "metodos_pago"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos_plataforma: {
        Row: {
          created_at: string
          cuota_id: number
          fecha_pago: string
          folio: string
          id: number
          importe: number
          metodo_pago_id: number
          referencia: string | null
          registrado_por: string | null
        }
        Insert: {
          created_at?: string
          cuota_id: number
          fecha_pago: string
          folio?: string
          id?: number
          importe: number
          metodo_pago_id: number
          referencia?: string | null
          registrado_por?: string | null
        }
        Update: {
          created_at?: string
          cuota_id?: number
          fecha_pago?: string
          folio?: string
          id?: number
          importe?: number
          metodo_pago_id?: number
          referencia?: string | null
          registrado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_plataforma_cuota_id_fkey"
            columns: ["cuota_id"]
            isOneToOne: true
            referencedRelation: "cuotas_plataforma"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_plataforma_metodo_pago_id_fkey"
            columns: ["metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "metodos_pago"
            referencedColumns: ["id"]
          },
        ]
      }
      perfiles: {
        Row: {
          activo: boolean
          created_at: string
          email: string
          fraccionamiento_id: number | null
          id: string
          nombre: string
          rol: Database["public"]["Enums"]["rol_usuario"]
        }
        Insert: {
          activo?: boolean
          created_at?: string
          email: string
          fraccionamiento_id?: number | null
          id: string
          nombre: string
          rol: Database["public"]["Enums"]["rol_usuario"]
        }
        Update: {
          activo?: boolean
          created_at?: string
          email?: string
          fraccionamiento_id?: number | null
          id?: string
          nombre?: string
          rol?: Database["public"]["Enums"]["rol_usuario"]
        }
        Relationships: [
          {
            foreignKeyName: "perfiles_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_generaciones: {
        Row: {
          created_at: string
          domicilio_id: number
        }
        Insert: {
          created_at?: string
          domicilio_id: number
        }
        Update: {
          created_at?: string
          domicilio_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "pin_generaciones_domicilio_id_fkey"
            columns: ["domicilio_id"]
            isOneToOne: true
            referencedRelation: "domicilios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pin_generaciones_domicilio_id_fkey"
            columns: ["domicilio_id"]
            isOneToOne: true
            referencedRelation: "domicilios_info"
            referencedColumns: ["id"]
          },
        ]
      }
      pines_acceso: {
        Row: {
          actualizado_at: string
          domicilio_id: number
          fraccionamiento_id: number
          pin: string
        }
        Insert: {
          actualizado_at?: string
          domicilio_id: number
          fraccionamiento_id?: number
          pin: string
        }
        Update: {
          actualizado_at?: string
          domicilio_id?: number
          fraccionamiento_id?: number
          pin?: string
        }
        Relationships: [
          {
            foreignKeyName: "pines_acceso_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "pines_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_enlaces: {
        Row: {
          created_at: string
          domicilio_id: number
          fraccionamiento_id: number
          qr_id: string
          token: string
        }
        Insert: {
          created_at?: string
          domicilio_id: number
          fraccionamiento_id: number
          qr_id: string
          token: string
        }
        Update: {
          created_at?: string
          domicilio_id?: number
          fraccionamiento_id?: number
          qr_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_enlaces_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "qr_enlaces_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      recargo_cuota: {
        Row: {
          concepto_recargo_id: number
          created_at: string
          cuota_id: number
          fraccionamiento_id: number
          id: number
        }
        Insert: {
          concepto_recargo_id: number
          created_at?: string
          cuota_id: number
          fraccionamiento_id?: number
          id?: number
        }
        Update: {
          concepto_recargo_id?: number
          created_at?: string
          cuota_id?: number
          fraccionamiento_id?: number
          id?: number
        }
        Relationships: [
          {
            foreignKeyName: "recargo_cuota_concepto_recargo_id_fkey"
            columns: ["concepto_recargo_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "conceptos_recargo"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "recargo_cuota_cuota_id_fkey"
            columns: ["cuota_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "cuotas"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "recargo_cuota_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      reglas_cobro: {
        Row: {
          concepto_recargo_id: number | null
          cuotas_para_moroso: number
          dia_generacion: number | null
          dia_vencimiento: number | null
          dias_gracia: number
          fraccionamiento_id: number
          recargo_desde: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          concepto_recargo_id?: number | null
          cuotas_para_moroso?: number
          dia_generacion?: number | null
          dia_vencimiento?: number | null
          dias_gracia?: number
          fraccionamiento_id: number
          recargo_desde?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          concepto_recargo_id?: number | null
          cuotas_para_moroso?: number
          dia_generacion?: number | null
          dia_vencimiento?: number | null
          dias_gracia?: number
          fraccionamiento_id?: number
          recargo_desde?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reglas_cobro_concepto_recargo_id_fkey"
            columns: ["concepto_recargo_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "conceptos_recargo"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "reglas_cobro_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: true
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      residentes: {
        Row: {
          created_at: string
          domicilio_id: number
          es_principal: boolean | null
          fraccionamiento_id: number
          id: number
          nombre: string
          telefono: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          domicilio_id: number
          es_principal?: boolean | null
          fraccionamiento_id?: number
          id?: number
          nombre: string
          telefono?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          domicilio_id?: number
          es_principal?: boolean | null
          fraccionamiento_id?: number
          id?: number
          nombre?: string
          telefono?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "residentes_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "residentes_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "residentes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "cuentas_residente"
            referencedColumns: ["user_id"]
          },
        ]
      }
      sincronizacion_leases: {
        Row: {
          fraccionamiento_id: number
          hasta: string
          token: string
        }
        Insert: {
          fraccionamiento_id: number
          hasta: string
          token: string
        }
        Update: {
          fraccionamiento_id?: number
          hasta?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "sincronizacion_leases_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: true
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      sincronizaciones_acceso: {
        Row: {
          carga: Json
          created_at: string
          domicilio_id: number | null
          entidad: string
          entidad_id: number | null
          estado: string
          fraccionamiento_id: number
          id: string
          intentos: number
          operacion: string
          proximo_intento_at: string
          ultimo_error: string | null
          updated_at: string
        }
        Insert: {
          carga?: Json
          created_at?: string
          domicilio_id?: number | null
          entidad: string
          entidad_id?: number | null
          estado?: string
          fraccionamiento_id?: number
          id?: string
          intentos?: number
          operacion: string
          proximo_intento_at?: string
          ultimo_error?: string | null
          updated_at?: string
        }
        Update: {
          carga?: Json
          created_at?: string
          domicilio_id?: number | null
          entidad?: string
          entidad_id?: number | null
          estado?: string
          fraccionamiento_id?: number
          id?: string
          intentos?: number
          operacion?: string
          proximo_intento_at?: string
          ultimo_error?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sincronizaciones_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_cuentas: {
        Row: {
          cobros_habilitados: boolean
          comision_a_cargo: string
          cuenta_id: string
          fraccionamiento_id: number
          origen: string
          updated_at: string
        }
        Insert: {
          cobros_habilitados?: boolean
          comision_a_cargo?: string
          cuenta_id: string
          fraccionamiento_id: number
          origen?: string
          updated_at?: string
        }
        Update: {
          cobros_habilitados?: boolean
          comision_a_cargo?: string
          cuenta_id?: string
          fraccionamiento_id?: number
          origen?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stripe_cuentas_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: true
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_invitaciones: {
        Row: {
          creada_por: string | null
          created_at: string
          expira_at: string
          fraccionamiento_id: number
          id: number
          token_hash: string
          usada_at: string | null
        }
        Insert: {
          creada_por?: string | null
          created_at?: string
          expira_at: string
          fraccionamiento_id: number
          id?: number
          token_hash: string
          usada_at?: string | null
        }
        Update: {
          creada_por?: string | null
          created_at?: string
          expira_at?: string
          fraccionamiento_id?: number
          id?: number
          token_hash?: string
          usada_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stripe_invitaciones_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      tarjetas_acceso: {
        Row: {
          created_at: string
          descripcion: string | null
          domicilio_id: number
          fraccionamiento_id: number
          id: number
          numero: string
          tarjeta_id: string | null
        }
        Insert: {
          created_at?: string
          descripcion?: string | null
          domicilio_id: number
          fraccionamiento_id?: number
          id?: number
          numero: string
          tarjeta_id?: string | null
        }
        Update: {
          created_at?: string
          descripcion?: string | null
          domicilio_id?: number
          fraccionamiento_id?: number
          id?: number
          numero?: string
          tarjeta_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tarjetas_acceso_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "tarjetas_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      telefonos_acceso: {
        Row: {
          created_at: string
          domicilio_id: number
          fraccionamiento_id: number
          id: number
          residente_id: number | null
          telefono: string
          telefono_id: string | null
        }
        Insert: {
          created_at?: string
          domicilio_id: number
          fraccionamiento_id?: number
          id?: number
          residente_id?: number | null
          telefono: string
          telefono_id?: string | null
        }
        Update: {
          created_at?: string
          domicilio_id?: number
          fraccionamiento_id?: number
          id?: number
          residente_id?: number | null
          telefono?: string
          telefono_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "telefonos_acceso_domicilio_id_fkey"
            columns: ["domicilio_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "domicilios"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
          {
            foreignKeyName: "telefonos_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "telefonos_acceso_residente_id_fkey"
            columns: ["residente_id", "fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "residentes"
            referencedColumns: ["id", "fraccionamiento_id"]
          },
        ]
      }
      tipo_pago: {
        Row: {
          created_at: string
          id: number
          name: string
        }
        Insert: {
          created_at?: string
          id?: number
          name: string
        }
        Update: {
          created_at?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      tipos_movimientos: {
        Row: {
          created_at: string
          id: number
          name: string
        }
        Insert: {
          created_at?: string
          id?: number
          name: string
        }
        Update: {
          created_at?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      vigilancia_salidas: {
        Row: {
          created_at: string
          fraccionamiento_id: number
          id: number
          nombre: string
          orden: number
          salida_id: string
        }
        Insert: {
          created_at?: string
          fraccionamiento_id: number
          id?: never
          nombre: string
          orden?: number
          salida_id: string
        }
        Update: {
          created_at?: string
          fraccionamiento_id?: number
          id?: never
          nombre?: string
          orden?: number
          salida_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vigilancia_salidas_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      cuotas_info: {
        Row: {
          anio: number | null
          cancelada_en: string | null
          cancelada_por_nombre: string | null
          concepto: string | null
          concepto_id: number | null
          created_at: string | null
          direccion: string | null
          domicilio_id: number | null
          estatus: string | null
          estatus_calculado: string | null
          fecha_vencimiento: string | null
          fecha_vencimiento_formated: string | null
          id: number | null
          importe_base: number | null
          importe_cuota: number | null
          mes: number | null
          monto_descuento: number | null
          monto_recargo: number | null
          motivo_cancelacion: string | null
          periodo: string | null
          residente_principal: string | null
        }
        Relationships: []
      }
      domicilio_concepto_info: {
        Row: {
          concepto_id: number | null
          concepto_nombre: string | null
          direccion: string | null
          domicilio_id: number | null
          id: number | null
          importe: number | null
        }
        Relationships: []
      }
      domicilios_info: {
        Row: {
          acceso: string | null
          acceso_manual: boolean | null
          direccion: string | null
          es_servicio: boolean | null
          estatus: string | null
          fecha_alta: string | null
          id: number | null
          id_concepto: number | null
          medios: Database["public"]["Enums"]["medio_acceso"][] | null
          observaciones: string | null
          perfil_servicio_nombre: string | null
          residente_principal: string | null
          tipo_cuota: string | null
        }
        Relationships: []
      }
      movimientos_info: {
        Row: {
          created_at: string | null
          descripcion: string | null
          fecha_movimiento: string | null
          id: number | null
          importe: number | null
          metodo_pago: string | null
          metodo_pago_id: number | null
          referencia: string | null
          tipo_id: number | null
          tipo_movimiento: string | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_financieros_metodo_pago_id_fkey"
            columns: ["metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "metodos_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_financieros_tipo_id_fkey"
            columns: ["tipo_id"]
            isOneToOne: false
            referencedRelation: "tipos_movimientos"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos_info: {
        Row: {
          anio: number | null
          concepto: string | null
          concepto_id: number | null
          created_at: string | null
          cuota_id: number | null
          direccion: string | null
          domicilio_id: number | null
          fecha_pago: string | null
          id: number | null
          importe: number | null
          mes: number | null
          metodo_pago: string | null
          metodo_pago_id: number | null
          referencia: string | null
          tiene_recibo: boolean | null
          tipo_pago_id: number | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conceptos_pago_tipo_pago_id_fkey"
            columns: ["tipo_pago_id"]
            isOneToOne: false
            referencedRelation: "tipo_pago"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagos_metodo_pago_id_fkey"
            columns: ["metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "metodos_pago"
            referencedColumns: ["id"]
          },
        ]
      }
      reporte_pagos_detalle: {
        Row: {
          domicilio_id: number | null
          fecha_pago: string | null
          id: number | null
          importe: number | null
          metodo_pago_id: number | null
          metodo_pago_nombre: string | null
          nombre_usuario: string | null
          referencia: string | null
          tiene_recibo: boolean | null
          user_id: string | null
          usuario: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_metodo_pago_id_fkey"
            columns: ["metodo_pago_id"]
            isOneToOne: false
            referencedRelation: "metodos_pago"
            referencedColumns: ["id"]
          },
        ]
      }
      reporte_pagos_en_linea: {
        Row: {
          clave: string | null
          comision: number | null
          comision_a_cargo: string | null
          comision_absorbida: number | null
          concepto: string | null
          detalle: string | null
          direccion: string | null
          domicilio_id: number | null
          estado: string | null
          fecha_pago: string | null
          fraccionamiento_id: number | null
          importe: number | null
          intento_id: number | null
          pago_id: number | null
          payment_intent_id: string | null
          periodo: string | null
          residente: string | null
        }
        Relationships: []
      }
      residentes_info: {
        Row: {
          created_at: string | null
          direccion: string | null
          domicilio_id: number | null
          es_principal: boolean | null
          id: number | null
          nombre: string | null
          telefono: string | null
        }
        Relationships: []
      }
      resumen_financiero_completo: {
        Row: {
          egresos_mes: number | null
          egresos_mes_anterior: number | null
          ingresos_mes: number | null
          ingresos_mes_anterior: number | null
          saldo_actual: number | null
          total_egresos: number | null
          total_ingresos: number | null
        }
        Relationships: []
      }
      sincronizaciones_abiertas: {
        Row: {
          carga: Json | null
          created_at: string | null
          direccion: string | null
          domicilio_id: number | null
          entidad: string | null
          entidad_id: number | null
          estado: string | null
          fraccionamiento_id: number | null
          id: string | null
          intentos: number | null
          operacion: string | null
          proximo_intento_at: string | null
          ultimo_error: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sincronizaciones_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      sincronizaciones_ultimas: {
        Row: {
          created_at: string | null
          entidad: string | null
          entidad_id: number | null
          estado: string | null
          fraccionamiento_id: number | null
          id: string | null
          ultimo_error: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sincronizaciones_acceso_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
      users_info: {
        Row: {
          created_at: string | null
          email: string | null
          fraccionamiento_id: number | null
          id: string | null
          is_active: boolean | null
          rol: Database["public"]["Enums"]["rol_usuario"] | null
          user_name: string | null
        }
        Insert: {
          created_at?: string | null
          email?: string | null
          fraccionamiento_id?: number | null
          id?: string | null
          is_active?: boolean | null
          rol?: Database["public"]["Enums"]["rol_usuario"] | null
          user_name?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string | null
          fraccionamiento_id?: number | null
          id?: string | null
          is_active?: boolean | null
          rol?: Database["public"]["Enums"]["rol_usuario"] | null
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "perfiles_fraccionamiento_id_fkey"
            columns: ["fraccionamiento_id"]
            isOneToOne: false
            referencedRelation: "fraccionamientos"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      adquirir_sincronizacion: {
        Args: {
          p_fraccionamiento_id: number
          p_segundos?: number
          p_token: string
        }
        Returns: boolean
      }
      ajustar_comision_stripe: {
        Args: { p_comision_stripe: number; p_intento_id: number }
        Returns: Json
      }
      anios_movimientos: { Args: never; Returns: number[] }
      buscar_cuotas_periodo: {
        Args: {
          p_anio: number
          p_estatus?: string
          p_mes: number
          p_q?: string
        }
        Returns: {
          anio: number
          cancelada_en: string
          cancelada_por_nombre: string
          concepto: string
          concepto_id: number
          created_at: string
          direccion: string
          domicilio_id: number
          estatus: string
          estatus_calculado: string
          fecha_vencimiento: string
          fecha_vencimiento_formated: string
          id: number
          importe_base: number
          importe_cuota: number
          mes: number
          monto_descuento: number
          monto_recargo: number
          motivo_cancelacion: string
          orden: number
          periodo: string
          residente_principal: string
        }[]
      }
      buscar_domicilios: {
        Args: {
          p_acceso?: string
          p_estatus?: string
          p_q?: string
          p_tipo_cuota?: string
        }
        Returns: {
          acceso: string
          acceso_manual: boolean
          direccion: string
          es_servicio: boolean
          estatus: string
          fecha_alta: string
          id: number
          id_concepto: number
          medios: Database["public"]["Enums"]["medio_acceso"][]
          observaciones: string
          orden: number
          perfil_servicio_nombre: string
          residente_principal: string
          tipo_cuota: string
        }[]
      }
      buscar_movimientos: {
        Args: { p_anio?: number; p_mes?: number; p_q?: string; p_tipo?: number }
        Returns: {
          created_at: string | null
          descripcion: string | null
          fecha_movimiento: string | null
          id: number | null
          importe: number | null
          metodo_pago: string | null
          metodo_pago_id: number | null
          referencia: string | null
          tipo_id: number | null
          tipo_movimiento: string | null
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "movimientos_info"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      buscar_pagos: {
        Args: {
          p_anio?: number
          p_concepto?: string
          p_mes?: number
          p_q?: string
        }
        Returns: {
          anio: number | null
          concepto: string | null
          concepto_id: number | null
          created_at: string | null
          cuota_id: number | null
          direccion: string | null
          domicilio_id: number | null
          fecha_pago: string | null
          id: number | null
          importe: number | null
          mes: number | null
          metodo_pago: string | null
          metodo_pago_id: number | null
          referencia: string | null
          tiene_recibo: boolean | null
          tipo_pago_id: number | null
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "pagos_info"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      buscar_residentes: {
        Args: { p_domicilio_id?: number; p_q?: string }
        Returns: {
          created_at: string
          direccion: string
          domicilio_id: number
          es_principal: boolean
          fraccionamiento_id: number
          id: number
          nombre: string
          orden: number
          telefono: string
          user_id: string
        }[]
      }
      buscar_usuarios: {
        Args: {
          p_activos: boolean
          p_fraccionamiento_id?: number
          p_q?: string
        }
        Returns: {
          created_at: string | null
          email: string | null
          fraccionamiento_id: number | null
          id: string | null
          is_active: boolean | null
          rol: Database["public"]["Enums"]["rol_usuario"] | null
          user_name: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "users_info"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cancelar_cuotas: {
        Args: { p_cuota_ids: number[]; p_motivo: string }
        Returns: number
      }
      cancelar_sincronizaciones: {
        Args: { p_fraccionamiento_id: number }
        Returns: number
      }
      cobranza_actualizar_mensualidad: {
        Args: {
          p_dia_vencimiento?: number
          p_fraccionamiento_id: number
          p_mensualidad: number
        }
        Returns: undefined
      }
      cobranza_cancelar_cuota: {
        Args: { p_cuota_id: number; p_motivo: string }
        Returns: undefined
      }
      cobranza_crear_cuota: {
        Args: { p_anio: number; p_fraccionamiento_id: number; p_mes: number }
        Returns: number
      }
      cobranza_eliminar_cuota: {
        Args: { p_cuota_id: number }
        Returns: undefined
      }
      cobranza_eliminar_pago: {
        Args: { p_pago_id: number }
        Returns: undefined
      }
      cobranza_eliminar_pago_extra: {
        Args: { p_pago_id: number }
        Returns: undefined
      }
      cobranza_generar_cuotas: {
        Args: { p_anio: number; p_mes: number }
        Returns: Json
      }
      cobranza_reactivar_cuota: {
        Args: { p_cuota_id: number }
        Returns: undefined
      }
      cobranza_registrar_pago: {
        Args: {
          p_cuota_id: number
          p_fecha_pago: string
          p_metodo_pago_id: number
          p_referencia?: string
        }
        Returns: number
      }
      cobranza_registrar_pago_extra: {
        Args: {
          p_concepto: string
          p_fecha_pago: string
          p_fraccionamiento_id: number
          p_importe: number
          p_metodo_pago_id: number
          p_referencia?: string
        }
        Returns: number
      }
      cobranza_resumen: {
        Args: { p_id?: number }
        Returns: {
          activo: boolean
          dia_vencimiento: number
          id: number
          importe_pendiente: number
          importe_vencido: number
          mensualidad: number
          nombre: string
          pendientes: number
          ultimo_pago: string
          vencidas: number
        }[]
      }
      desvincular_instalacion: {
        Args: { p_fraccionamiento_id: number }
        Returns: undefined
      }
      domicilios_vigilancia: {
        Args: { p_busqueda?: string; p_desde?: number; p_limite?: number }
        Returns: {
          acceso_activo: boolean
          direccion: string
          domicilio_id: number
          es_servicio: boolean
          residente_principal: string
          telefono_mascara: string
          tiene_telefono: boolean
          total: number
        }[]
      }
      eliminar_domicilio: {
        Args: { p_domicilio_id: number; p_fraccionamiento_id?: number }
        Returns: boolean
      }
      eliminar_fraccionamiento: {
        Args: { p_fraccionamiento_id: number }
        Returns: string[]
      }
      estado_acceso_domicilio: {
        Args: { p_domicilio_id: number }
        Returns: {
          acceso_forzado: string
          es_moroso: boolean
          forzado_en: string
          forzado_por_nombre: string
        }[]
      }
      estado_app_domicilio: { Args: { p_domicilio_id: number }; Returns: Json }
      forzar_acceso: {
        Args: { p_domicilio_id: number; p_valor: string }
        Returns: undefined
      }
      generar_cuota_domicilio: {
        Args: { p_anio: number; p_domicilio_id: number; p_mes: number }
        Returns: undefined
      }
      generar_cuotas: {
        Args: { p_anio: number; p_mes: number }
        Returns: undefined
      }
      liberar_sincronizacion: {
        Args: { p_fraccionamiento_id: number; p_token: string }
        Returns: undefined
      }
      medios_domicilio: {
        Args: { p_domicilio_id: number }
        Returns: Database["public"]["Enums"]["medio_acceso"][]
      }
      opciones_pagos: {
        Args: never
        Returns: {
          anios: number[]
          conceptos: string[]
        }[]
      }
      perfil_deseado: { Args: { p_domicilio_id: number }; Returns: string }
      procesar_reglas_cobro: { Args: never; Returns: undefined }
      reactivar_cuota: { Args: { p_cuota_id: number }; Returns: number }
      recalcular_permisos_acceso: {
        Args: { p_fraccionamiento_id?: number }
        Returns: number
      }
      registrar_pago_en_linea: {
        Args: {
          p_comision_stripe?: number
          p_intento_id: number
          p_payment_intent: string
        }
        Returns: Json
      }
      reordenar_app_botones: {
        Args: { p_fraccionamiento_id: number; p_ids: number[] }
        Returns: undefined
      }
      residentes_con_cuenta: {
        Args: { p_domicilio_id: number }
        Returns: number
      }
      resumen_cuotas_periodo: {
        Args: {
          p_anio: number
          p_estatus?: string
          p_mes: number
          p_q?: string
        }
        Returns: {
          importe: number
          pendientes: number
          total: number
        }[]
      }
      resumen_domicilios: {
        Args: {
          p_acceso?: string
          p_estatus?: string
          p_q?: string
          p_tipo_cuota?: string
        }
        Returns: {
          al_corriente: number
          morosos: number
          total: number
        }[]
      }
      resumen_eliminar_domicilio: {
        Args: { p_domicilio_id: number }
        Returns: {
          controles: number
          cuotas: number
          pagos: boolean
          pin: boolean
          residentes: number
          tarjetas: number
        }[]
      }
      resumen_eliminar_fraccionamiento: {
        Args: { p_fraccionamiento_id: number }
        Returns: Json
      }
      resumen_movimientos: {
        Args: { p_anio?: number; p_mes?: number; p_q?: string; p_tipo?: number }
        Returns: {
          egresos: number
          ingresos: number
          total: number
        }[]
      }
      resumen_pagos: {
        Args: {
          p_anio?: number
          p_concepto?: string
          p_mes?: number
          p_q?: string
        }
        Returns: {
          extras: number
          importe: number
          total: number
        }[]
      }
      texto_busqueda: { Args: { p: string }; Returns: string }
      vincular_cuenta_stripe_admin: {
        Args: {
          p_cobros: boolean
          p_cuenta_id: string
          p_fraccionamiento_id: number
        }
        Returns: undefined
      }
    }
    Enums: {
      medio_acceso: "tarjeta" | "control" | "pin" | "telefono" | "qr"
      rol_usuario:
        | "super_admin"
        | "administrador"
        | "tesorero"
        | "comite"
        | "vigilancia"
        | "soporte"
        | "cobranza"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      medio_acceso: ["tarjeta", "control", "pin", "telefono", "qr"],
      rol_usuario: [
        "super_admin",
        "administrador",
        "tesorero",
        "comite",
        "vigilancia",
        "soporte",
        "cobranza",
      ],
    },
  },
} as const

