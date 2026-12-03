
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@^1";

interface ReqPayload {
  full_name: string;
  email: string;
  role: "admin" | "senior_admin" | "art_director";
}

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    // Принимаем только POST-запросы
    if (req.method !== "POST") {
      return Response.json(
        { error: "Метод запроса не поддерживается." },
        { status: 405 }
      );
    }

    // Получаем ID пользователя, который отправил приглашение
    const userId = ctx.userClaims?.id;

    if (!userId) {
      return Response.json(
        { error: "Необходима авторизация." },
        { status: 401 }
      );
    }

    // Читаем данные приглашения
    let payload: ReqPayload;

    try {
      payload = await req.json();
    } catch {
      return Response.json(
        { error: "Некорректный формат запроса." },
        { status: 400 }
      );
    }

    const fullName = payload.full_name?.trim();
    const email = payload.email?.trim().toLowerCase();
    const role = payload.role;

    if (!fullName || !email || !email.includes("@")) {
      return Response.json(
        { error: "Проверь имя и электронную почту." },
        { status: 400 }
      );
    }

    // Разрешённые роли для приглашения
    const allowedRoles = ["admin", "senior_admin", "art_director"];

    if (!allowedRoles.includes(role)) {
      return Response.json(
        { error: "Недопустимая роль." },
        { status: 400 }
      );
    }

    // Проверяем профиль приглашающего
    const { data: profile, error: profileError } =
      await ctx.supabaseAdmin
        .from("profiles")
        .select("role, is_active")
        .eq("id", userId)
        .maybeSingle();

    if (profileError) {
      return Response.json(
        { error: "Не удалось проверить права пользователя." },
        { status: 500 }
      );
    }

    if (!profile || !profile.is_active) {
      return Response.json(
        { error: "Активный профиль пользователя не найден." },
        { status: 403 }
      );
    }

    // Определяем, кто имеет право приглашать
   const isOwner = profile.role === "owner";
const isArtDirector = profile.role === "art_director";
const isSeniorAdmin = profile.role === "senior_admin";


// Проверем, имеет ли пользователь право приглашать сотрудников
    if (!isOwner && !isArtDirector && !isSeniorAdmin) {
      return Response.json(
        { error: "У вас нет прав на приглашение сотрудников." },
        { status: 403 }
      );
    }

    // Арт-директор может приглашать администраторов
// и старших администраторов
if (
  isArtDirector &&
  role !== "admin" &&
  role !== "senior_admin"
) {
      return Response.json(
        { error: "Вы можете приглашать только администраторов." },
        { status: 403 }
      );
    }

  //Старший администратор может приглашать только админитратор
  if (isSeniorAdmin && role !== "admin") {
  return Response.json(
    { error: "Вы можете приглашать только администраторов." },
    { status: 403 }
  );
}

    // Отправляем приглашение на почту
    const { data, error: inviteError } =
  await ctx.supabaseAdmin.auth.admin.inviteUserByEmail(email, {
    data: {
      full_name: fullName
    },
    redirectTo: "http://localhost:5173/set-password"
  });

    if (inviteError || !data.user) {
      return Response.json(
        {
          error:
            inviteError?.message ||
            "Не удалось отправить приглашение."
        },
        { status: 400 }
      );
    }

    // Создаём профиль нового сотрудника
    const { error: insertError } =
      await ctx.supabaseAdmin
        .from("profiles")
        .insert({
          id: data.user.id,
          full_name: fullName,
          role: role,
          is_active: true
        });

    // Если профиль не удалось создать — удаляем созданный аккаунт
    if (insertError) {
      await ctx.supabaseAdmin.auth.admin.deleteUser(data.user.id);

      return Response.json(
        { error: "Не удалось создать профиль сотрудника." },
        { status: 500 }
      );
    }

    return Response.json({
      success: true,
      message: "Приглашение сотруднику отправлено."
    });
  })
};
