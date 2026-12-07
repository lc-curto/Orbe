<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class Installment extends Model
{
    protected $fillable = [
        'installment_plan_id',
        'operation_id',
        'sequence',
        'amount',
        'due_at',
        'state',
    ];

    protected $casts = [
        'sequence' => 'integer',
        'amount' => 'decimal:4',
        'due_at' => 'date:Y-m-d',
    ];

    public function plan(): BelongsTo
    {
        return $this->belongsTo(InstallmentPlan::class, 'installment_plan_id');
    }

    public function operation(): BelongsTo
    {
        return $this->belongsTo(Operation::class);
    }
}
