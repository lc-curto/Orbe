<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class InstallmentPlan extends Model
{
    protected $fillable = [
        'user_id',
        'category_id',
        'description',
        'incurred_at',
        'total_amount',
        'installments_count',
        'first_due_at',
        'due_day',
        'frequency',
        'state',
        'idempotency_key',
        'idempotency_payload_hash',
    ];

    protected $casts = [
        'total_amount' => 'decimal:4',
        'installments_count' => 'integer',
        'first_due_at' => 'date:Y-m-d',
        'due_day' => 'integer',
        'incurred_at' => 'date:Y-m-d',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function installments(): HasMany
    {
        return $this->hasMany(Installment::class)->orderBy('sequence');
    }

    public function changes(): HasMany
    {
        return $this->hasMany(InstallmentPlanChange::class)->orderByDesc('created_at');
    }
}
