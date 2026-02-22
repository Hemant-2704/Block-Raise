# crowdfunding-Smart-Contract-project-
 Crowd funding in blockchain a campaign in which we can gather fund.
 
Anyone can create a campaign with a title, description, ETH goal, deadline.
 *  • Contributors send ETH before the deadline. Funds are LOCKED until it ends.
 *  • Goal reached by deadline  → campaign = Successful
                                 creator calls withdraw() → gets 100% of raised ETH
 *  • Goal NOT reached          → anyone calls markFailed() after deadline
                                 contributors call claimRefund() → full ETH back
 *  • Creator can cancel()  anytime while Active → contributors claim refunds
 *  • No platform fee. No early contributor withdrawal.
