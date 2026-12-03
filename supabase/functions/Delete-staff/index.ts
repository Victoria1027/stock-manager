
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@^1";

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    console.log("DELETE-STAFF FUNCTION STARTED");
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

    // Проверяем формат запроса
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
        { error: "Не указан сотрудник для удаления." },
        { status: 400 }
      );
    }

    // Получаем профиль того, кто выполняет удаление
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

    // Нельзя удалить самого себя
    if (employeeId === userId) {
      return Response.json(
        { error: "Нельзя удалить собственный аккаунт." },
        { status: 403 }
      );
    }

    // Получаем профиль сотрудника
    const { data: employee, error: employeeError } =
      await ctx.supabaseAdmin
        .from("profiles")
        .select("role, full_name")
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

    // Владельца удалить нельзя
    if (employee.role === "owner") {
      return Response.json(
        { error: "Нельзя удалить владельца приложения." },
        { status: 403 }
      );
    }

    // Матрица полномочий
    const permissions: Record<string, string[]> = {
      owner: ["admin", "senior_admin", "art_director"],
      art_director: ["admin", "senior_admin"],
      senior_admin: ["admin"],
      admin: []
    };

    const allowedRoles = permissions[caller.role] || [];

    if (!allowedRoles.includes(employee.role)) {
      return Response.json(
        { error: "У вас нет прав на удаление этого сотрудника." },
        { status: 403 }
      );
    }

    // Владелец может удалять сотрудников даже с историей.
    // Для остальных руководителей проверяем наличие истории.
    const isOwner = caller.role === "owner";

    if (!isOwner) {
      // Проверяем складские операции сотрудника
      const { count: stockOperations, error: movementsError } =
        await ctx.supabaseAdmin
          .from("stock_movements")
          .select("id", { count: "exact", head: true })
          .eq("performed_by", employeeId);

      if (movementsError) {
        return Response.json(
          { error: "Не удалось проверить историю складских операций." },
          { status: 500 }
        );
      }

      // Проверяем деактивированные сотрудником товары
      const { count: deactivatedProducts, error: productsError } =
        await ctx.supabaseAdmin
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("deactivated_by", employeeId);

      if (productsError) {
        return Response.json(
          { error: "Не удалось проверить историю товаров." },
          { status: 500 }
        );
      }

      if (
        (stockOperations || 0) > 0 ||
        (deactivatedProducts || 0) > 0
      ) {
        return Response.json(
          {
            error:
              "У сотрудника есть история действий. Полное удаление невозможно. Используйте деактивацию аккаунта."
          },
          { status: 409 }
        );
      }
    }

    // Удаляем аккаунт из Supabase Auth.
    // Профиль удалится через ON DELETE CASCADE.
    // Исторические ссылки станут NULL, снимки имени и email сохранятся.
    const { error: deleteError } =
      await ctx.supabaseAdmin.auth.admin.deleteUser(employeeId);

    if (deleteError) {
      return Response.json(
        { error: "Не удалось удалить аккаунт сотрудника." },
        { status: 500 }
      );
    }

    return Response.json({
      success: true,
      message: `Сотрудник ${employee.full_name} удалён.`
    });
  })
};
