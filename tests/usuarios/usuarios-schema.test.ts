import { describe, expect, it } from "vitest";
import {
  actualizarUsuarioSchema,
  crearUsuarioSchema,
  estadoUsuarioSchema,
  usuarioIdSchema,
} from "@/modules/usuarios/usuarios.schema";

describe("usuarios.schema", () => {
  describe("crearUsuarioSchema", () => {
    it("acepta un usuario operativo válido y normaliza el correo", () => {
      const res = crearUsuarioSchema.safeParse({
        nombre: "  María Rojas  ",
        email: "  Vendedor1@UnFindeTranqui.PE ",
        rol: "vendedor",
        password: "clave123",
      });

      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.nombre).toBe("María Rojas");
        expect(res.data.email).toBe("vendedor1@unfindetranqui.pe");
        expect(res.data.rol).toBe("vendedor");
      }
    });

    it("rechaza asignar el rol técnico 'administrador' al crear", () => {
      const res = crearUsuarioSchema.safeParse({
        nombre: "Usuario Técnico",
        email: "tecnico@unfindetranqui.pe",
        rol: "administrador",
        password: "clave123",
      });

      expect(res.success).toBe(false);
    });

    it("rechaza contraseñas menores a 6 caracteres o compuestas solo por espacios", () => {
      const corta = crearUsuarioSchema.safeParse({
        nombre: "Carlos",
        email: "carlos@unfindetranqui.pe",
        rol: "almacenero",
        password: "123",
      });
      const espacios = crearUsuarioSchema.safeParse({
        nombre: "Carlos",
        email: "carlos@unfindetranqui.pe",
        rol: "almacenero",
        password: "      ",
      });

      expect(corta.success).toBe(false);
      expect(espacios.success).toBe(false);
    });
  });

  describe("actualizarUsuarioSchema", () => {
    it("permite dejar la contraseña vacía para conservar la actual", () => {
      const res = actualizarUsuarioSchema.safeParse({
        nombre: "Carlos Mendoza",
        rol: "almacenero",
        password: "",
      });

      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.password).toBeUndefined();
      }
    });

    it("valida la longitud si se envía una nueva contraseña", () => {
      const invalida = actualizarUsuarioSchema.safeParse({
        nombre: "Carlos Mendoza",
        rol: "almacenero",
        password: "123",
      });
      const valida = actualizarUsuarioSchema.safeParse({
        nombre: "Carlos Mendoza",
        rol: "administrador_general",
        password: "nuevaPassword123",
      });

      expect(invalida.success).toBe(false);
      expect(valida.success).toBe(true);
    });
  });

  describe("estadoUsuarioSchema", () => {
    it("exige motivo de al menos 5 caracteres al dar de baja", () => {
      const sinMotivo = estadoUsuarioSchema.safeParse({ estado: "inactivo", motivo: "abc" });
      const conMotivo = estadoUsuarioSchema.safeParse({
        estado: "inactivo",
        motivo: "Fin de vínculo laboral",
      });

      expect(sinMotivo.success).toBe(false);
      expect(conMotivo.success).toBe(true);
    });

    it("permite reactivar sin exigir motivo", () => {
      const res = estadoUsuarioSchema.safeParse({ estado: "activo", motivo: "" });
      expect(res.success).toBe(true);
    });
  });

  describe("usuarioIdSchema", () => {
    it("valida UUIDs y rechaza identificadores no válidos", () => {
      expect(usuarioIdSchema.safeParse("11111111-1111-4111-8111-111111111111").success).toBe(true);
      expect(usuarioIdSchema.safeParse("42").success).toBe(false);
      expect(usuarioIdSchema.safeParse("no-es-uuid").success).toBe(false);
    });
  });
});