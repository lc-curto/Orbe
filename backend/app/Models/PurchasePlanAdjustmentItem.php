<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class PurchasePlanAdjustmentItem extends Model
{
    protected $fillable = [
        'adjustment_id',
        'purchase_allocation_id',
        'original_amount',
        'adjusted_amount',
        'difference_amount',
        'cancelled',
    ];

    protected $casts = [
        'original_amount' => 'decimal:4',
        'adjusted_amount' => 'decimal:4',
        'difference_amount' => 'decimal:4',
        'cancelled' => 'boolean',
    ];

    public function adjustment(): BelongsTo
    {
        return $this->belongsTo(PurchasePlanAdjustment::class, 'adjustment_id');
    }

    public function allocation(): BelongsTo
    {
        return $this->belongsTo(PurchaseAllocation::class, 'purchase_allocation_id');
    }
}
