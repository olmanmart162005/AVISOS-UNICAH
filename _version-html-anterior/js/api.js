/* =====================================================================
   api.js — Todas las llamadas a Supabase
   Avisos UNICAH · Prototipo académico · Proyecto KOFE

   Cada función devuelve los datos o lanza un Error con un mensaje claro
   en español, listo para mostrarse en pantalla.
   ===================================================================== */

const Api = (() => {

  /* Convierte los errores técnicos en mensajes entendibles para el usuario */
  function traducirError(error) {
    const msg = (error && (error.message || String(error))) || 'Error desconocido';

    if (/Failed to fetch|NetworkError|Load failed|ERR_INTERNET|network/i.test(msg)) {
      return 'No se pudo conectar con el servidor. Revisa tu conexión a internet e intenta de nuevo.';
    }
    if (/Could not find the function|schema cache|does not exist/i.test(msg)) {
      return 'La base de datos no está configurada. Ejecuta db/queries.sql en el SQL Editor de Supabase.';
    }
    if (/Invalid API key|No API key|apikey|JWT/i.test(msg)) {
      return 'La clave de Supabase no es válida. Revisa js/config.js.';
    }
    if (/permission denied/i.test(msg)) {
      return 'Permiso denegado por la base de datos. Vuelve a ejecutar db/queries.sql.';
    }
    // Mensajes propios de las funciones RPC (Cupo lleno, Credenciales incorrectas, etc.)
    return msg;
  }

  /* Verifica que la librería se haya cargado */
  function cliente() {
    if (!sb) {
      throw new Error('No se pudo cargar la librería de Supabase. Revisa tu conexión a internet y recarga la página.');
    }
    return sb;
  }

  /* Llamada genérica a una función RPC */
  async function rpc(nombre, parametros) {
    let respuesta;
    try {
      respuesta = await cliente().rpc(nombre, parametros);
    } catch (e) {
      throw new Error(traducirError(e));
    }
    if (respuesta.error) throw new Error(traducirError(respuesta.error));
    return respuesta.data;
  }

  return {
    /* Login: devuelve { id, cuenta, nombre, rol } */
    async iniciarSesion(cuenta, password) {
      const filas = await rpc('iniciar_sesion', { p_cuenta: cuenta, p_password: password });
      if (!Array.isArray(filas) || filas.length === 0) {
        throw new Error('Credenciales incorrectas');
      }
      return filas[0];
    },

    /* Lista de avisos con el estado del usuario (inscrito, leído, recordatorio) */
    async listarAvisos(usuarioId) {
      return (await rpc('listar_avisos', { p_usuario_id: usuarioId })) || [];
    },

    /* Categorías: lectura directa de la tabla (permitida por RLS) */
    async listarCategorias() {
      let respuesta;
      try {
        respuesta = await cliente().from('categorias').select('id, nombre, color').order('nombre');
      } catch (e) {
        throw new Error(traducirError(e));
      }
      if (respuesta.error) throw new Error(traducirError(respuesta.error));
      return respuesta.data || [];
    },

    /* Inscripción con control de cupo (puede lanzar "Cupo lleno") */
    inscribirse(usuarioId, avisoId) {
      return rpc('inscribirse', { p_usuario_id: usuarioId, p_aviso_id: avisoId });
    },

    cancelarInscripcion(usuarioId, avisoId) {
      return rpc('cancelar_inscripcion', { p_usuario_id: usuarioId, p_aviso_id: avisoId });
    },

    marcarLeido(usuarioId, avisoId) {
      return rpc('marcar_leido', { p_usuario_id: usuarioId, p_aviso_id: avisoId });
    },

    /* Devuelve true si el recordatorio quedó activo, false si se quitó */
    alternarRecordatorio(usuarioId, avisoId) {
      return rpc('alternar_recordatorio', { p_usuario_id: usuarioId, p_aviso_id: avisoId });
    },

    /* Avisos de HOY y MAÑANA (inscrito o con recordatorio) */
    async misRecordatorios(usuarioId) {
      return (await rpc('mis_recordatorios', { p_usuario_id: usuarioId })) || [];
    }
  };
})();
