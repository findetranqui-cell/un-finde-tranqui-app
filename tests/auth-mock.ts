export const authMockAdmin = {
  getClaims: async () => ({
    data: {
      claims: {
        sub: "00000000-0000-4000-8000-000000000001",
        email: "admin@unfindetranqui.pe",
      },
    },
  }),
};

export function usuarioTablaMock(rol = "administrador_general") {
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: async () => ({
      data: {
        id_usuario: "00000000-0000-4000-8000-000000000001",
        nombre: "Admin",
        email: "admin@unfindetranqui.pe",
        rol,
      },
      error: null,
    }),
  };
  return builder;
}