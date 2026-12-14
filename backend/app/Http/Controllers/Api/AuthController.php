<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;

final class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)],
            'password_confirmation' => ['required', 'string'],
        ]);

        $user = User::query()->create([
            'name' => $data['name'],
            'email' => strtolower($data['email']),
            'password' => Hash::make($data['password']),
        ]);
        $this->ensureDefaultCategories($user);

        return response()->json([
            'token' => $user->createToken('web')->plainTextToken,
            'user' => $user,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);
        $user = User::query()->where('email', strtolower($data['email']))->first();
        if ($user === null || !Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => 'As credenciais são inválidas.']);
        }
        $this->ensureDefaultExpenseCategories($user);

        return response()->json([
            'token' => $user->createToken($data['device_name'] ?? 'api')->plainTextToken,
            'user' => $user,
        ]);
    }

    private function ensureDefaultCategories(User $user): void
    {
        $categories = [
            ['key' => 'expense_housing', 'name' => 'Habitação', 'nature' => 'EXPENSE', 'classification' => 'FIXED'],
            ['key' => 'expense_food', 'name' => 'Alimentação', 'nature' => 'EXPENSE', 'classification' => 'VARIABLE'],
            ['key' => 'expense_transport', 'name' => 'Transportes', 'nature' => 'EXPENSE', 'classification' => 'VARIABLE'],
            ['key' => 'expense_health', 'name' => 'Saúde', 'nature' => 'EXPENSE', 'classification' => 'VARIABLE'],
            ['key' => 'expense_education', 'name' => 'Educação', 'nature' => 'EXPENSE', 'classification' => 'FIXED'],
            ['key' => 'expense_leisure', 'name' => 'Lazer', 'nature' => 'EXPENSE', 'classification' => 'VARIABLE'],
            ['key' => 'expense_insurance', 'name' => 'Seguros', 'nature' => 'EXPENSE', 'classification' => 'FIXED'],
            ['key' => 'expense_subscriptions', 'name' => 'Subscrições', 'nature' => 'EXPENSE', 'classification' => 'FIXED'],
            ['key' => 'income_salary', 'name' => 'Salário', 'nature' => 'INCOME', 'classification' => 'FIXED'],
            ['key' => 'income_self_employment', 'name' => 'Atividade independente', 'nature' => 'INCOME', 'classification' => 'VARIABLE'],
            ['key' => 'income_investments', 'name' => 'Investimentos', 'nature' => 'INCOME', 'classification' => 'VARIABLE'],
            ['key' => 'income_rentals', 'name' => 'Rendimentos de imóveis', 'nature' => 'INCOME', 'classification' => 'FIXED'],
            ['key' => 'income_other', 'name' => 'Outros rendimentos', 'nature' => 'INCOME', 'classification' => 'VARIABLE'],
        ];

        foreach ($categories as $category) {
            Category::query()->firstOrCreate(
                ['user_id' => $user->id, 'system_key' => $category['key']],
                [
                    'name' => $category['name'],
                    'nature' => $category['nature'],
                    'classification' => $category['classification'],
                    'is_system' => true,
                    'status' => 'ACTIVE',
                ],
            );
        }
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email']]);
        Password::sendResetLink(['email' => strtolower($data['email'])]);

        return response()->json(['message' => 'Se existir uma conta com esse email, enviámos instruções para recuperar a palavra-passe.']);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'confirmed', PasswordRule::min(8)],
            'password_confirmation' => ['required', 'string'],
        ]);

        $status = Password::reset(
            [
                'email' => strtolower($data['email']),
                'password' => $data['password'],
                'password_confirmation' => $data['password_confirmation'],
                'token' => $data['token'],
            ],
            function (User $user, string $password): void {
                $user->forceFill(['password' => Hash::make($password), 'remember_token' => Str::random(60)])->save();
                $user->tokens()->delete();
                event(new PasswordReset($user));
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => __($status)]);
        }

        return response()->json(['message' => 'A palavra-passe foi alterada. Já podes iniciar sessão.']);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();
        return response()->json(['message' => 'Sessão terminada.']);
    }

    public function me(Request $request): JsonResponse
    {
        $this->ensureDefaultCategories($request->user());

        return response()->json(['user' => $request->user()]);
    }
}
