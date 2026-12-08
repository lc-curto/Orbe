<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class InstallmentPlanChangeItem extends Model
{
    protected $fillable = [
        'installment_plan_change_id',
        'installment_id',
        'old_amount',
        'new_amount',
        'old_due_at',
        'new_due_at',
    ];

    protected $casts = [
        'old_amount' => 'decimal:4',
        'new_amount' => 'decimal:4',
        'old_due_at' => 'date:Y-m-d',
        'new_due_at' => 'date:Y-m-d',
    ];

    public function change(): BelongsTo
    {
        return $this->belongsTo(InstallmentPlanChange::class, 'installment_plan_change_id');
    }

    public function installment(): BelongsTo
    {
        return $this->belongsTo(Installment::class);
    }
}
