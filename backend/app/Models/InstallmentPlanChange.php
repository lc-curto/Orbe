<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class InstallmentPlanChange extends Model
{
    protected $fillable = [
        'user_id',
        'installment_plan_id',
        'old_total_amount',
        'new_total_amount',
        'remaining_amount',
        'next_due_at',
        'idempotency_key',
        'idempotency_payload_hash',
    ];

    protected $casts = [
        'old_total_amount' => 'decimal:4',
        'new_total_amount' => 'decimal:4',
        'remaining_amount' => 'decimal:4',
        'next_due_at' => 'date:Y-m-d',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(InstallmentPlan::class, 'installment_plan_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(InstallmentPlanChangeItem::class);
    }
}
