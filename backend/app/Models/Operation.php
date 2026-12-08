<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Operation extends Model
{
    protected $fillable = ['user_id', 'category_id', 'account_id', 'planned_account_id', 'operation_type', 'description', 'notes', 'installments_count', 'state', 'amount', 'effective_at', 'planned_at', 'transaction_at', 'source_operation_id', 'idempotency_key', 'idempotency_payload_hash'];

    protected $casts = ['amount' => 'decimal:4', 'effective_at' => 'datetime', 'planned_at' => 'datetime', 'transaction_at' => 'datetime', 'installments_count' => 'integer', 'has_purchase_reversal' => 'boolean'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function category()
    {
        return $this->belongsTo(Category::class);
    }

    public function account()
    {
        return $this->belongsTo(FinancialAccount::class);
    }

    public function plannedAccount()
    {
        return $this->belongsTo(FinancialAccount::class, 'planned_account_id');
    }

    public function source()
    {
        return $this->belongsTo(self::class, 'source_operation_id');
    }

    public function purchaseReversals()
    {
        return $this->hasMany(self::class, 'source_operation_id')
            ->where('operation_type', 'PURCHASE_REVERSAL');
    }

    public function purchaseRefunds()
    {
        return $this->hasMany(self::class, 'source_operation_id')
            ->where('operation_type', 'PURCHASE_REFUND');
    }

    public function purchasePlanAdjustments()
    {
        return $this->hasMany(PurchasePlanAdjustment::class, 'purchase_operation_id');
    }

    public function planAdjustment()
    {
        return $this->hasOne(PurchasePlanAdjustment::class, 'refund_operation_id');
    }

    public function entries()
    {
        return $this->hasMany(FinancialEntry::class);
    }

    public function purchaseAllocations()
    {
        return $this->hasMany(PurchaseAllocation::class, 'purchase_operation_id');
    }

    public function transferLegs()
    {
        return $this->hasMany(TransferLeg::class);
    }

    public function installment(): HasOne
    {
        return $this->hasOne(Installment::class);
    }

    public function recurrenceOccurrence(): HasOne
    {
        return $this->hasOne(RecurrenceOccurrence::class);
    }
}
