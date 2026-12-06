<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class PurchasePlanAdjustment extends Model
{
    protected $fillable = [
        'user_id',
        'purchase_operation_id',
        'refund_operation_id',
        'action',
        'refund_amount',
    ];

    protected $casts = ['refund_amount' => 'decimal:4'];

    public function purchase(): BelongsTo
    {
        return $this->belongsTo(Operation::class, 'purchase_operation_id');
    }

    public function refund(): BelongsTo
    {
        return $this->belongsTo(Operation::class, 'refund_operation_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(PurchasePlanAdjustmentItem::class, 'adjustment_id');
    }
}
