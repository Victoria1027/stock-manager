
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@^1";

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") {
      return Response.json(
        { error: "Метод запроса не поддерживается." },
        { status: 405 }
      );
    }

    const userId = ctx.userClaims?.id;

    if (!userId) {
      return Response.json(
        { error: "Необходима авторизация." },
        { status: 401 }
      );
    }

    // Проверяем тело запроса
    let payload: unknown;

    try {
      payload = await req.json();
    } catch {
      return Response.json(
        { error: "Некорректный формат запроса." },
        { status: 400 }
      );
    }

    const employeeId =
      typeof payload === "object" &&
      payload !== null &&
      "employee_id" in payload &&
      typeof payload.employee_id === "string"
        ? payload.employee_id.trim()
        : "";

    if (!employeeId) {
      return Response.json(
        { error: "Не указан сотрудник для деактивации." },
        { status: 400 }
      );
    }

    // Получаем профиль руководителя
    const { data: caller, error: callerError } =
      await ctx.supabaseAdmin
        .from("profiles")
        .select("role, is_active")
        .eq("id", userId)
        .maybeSingle();

    if (callerError) {
      return Response.json(
        { error: "Не удалось проверить ваши права." },
        { status: 500 }
      );
    }

    if (!caller || !caller.is_active) {
      return Response.json(
        { error: "Активный профиль пользователя не найден." },
        { status: 403 }
      );
    }

    // Нельзя деактивировать самого себя
    if (employeeId === userId) {
      return Response.json(
        { error: "Нельзя деактивировать собственный аккаунт." },
        { status: 403 }
      );
    }

    // Получаем профиль сотрудника
    const { data: employee, error: employeeError } =
      await ctx.supabaseAdmin
        .from("profiles")
        .select("role, full_name, is_active")
        .eq("id", employeeId)
        .maybeSingle();

    if (employeeError) {
      return Response.json(
        { error: "Не удалось найти профиль сотрудника." },
        { status: 500 }
      );
    }

    if (!employee) {
      return Response.json(
        { error: "Сотрудник не найден." },
        { status: 404 }
      );
    }

    // Владельца нельзя деактивировать
    if (employee.role === "owner") {
      return Response.json(
        { error: "Нельзя деактивировать владельца приложения." },
        { status: 403 }
      );
    }

    // Проверяем полномочия руководителя
    const permissions: Record<string, string[]> = {
      owner: ["admin", "senior_admin", "art_director"],
      art_director: ["admin", "senior_admin"],
      senior_admin: ["admin"],
      admin: []
    };

    const allowedRoles = permissions[caller.role] || [];

    if (!allowedRoles.includes(employee.role)) {
      return Response.json(
        { error: "У вас нет прав на деактивацию этого сотрудника." },
        { status: 403 }
      );
    }

    if (!employee.is_active) {
      return Response.json(
        { error: "Этот сотрудник уже деактивирован." },
        { status: 409 }
      );
    }

    // Отключаем сотрудника, сохраняя его профиль и историю
    const { data: updatedEmployee, error: updateError } =
      await ctx.supabaseAdmin
        .from("profiles")
        .update({ is_active: false })
        .eq("id", employeeId)
        .eq("is_active", true)
        .select("id")
        .maybeSingle();

    if (updateError) {
      return Response.json(
        { error: "Не удалось деактивировать сотрудника." },
        { status: 500 }
      );
    }

    if (!updatedEmployee) {
      return Response.json(
        { error: "Не удалось изменить статус сотрудника. Возможно, он уже деактивирован." },
        { status: 409 }
      );
    }

    return Response.json({
      success: true,
      message: `Сотрудник ${employee.full_name} деактивирован.`
    });
  })
};
